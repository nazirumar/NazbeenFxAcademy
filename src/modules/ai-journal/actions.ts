"use server";

import { revalidatePath } from "next/cache";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { fail, ok, type ApiResult } from "@/types/api";
import type { FormState } from "@/types/actions";
import { canAccessAiJournal } from "@/modules/journal/access";
import { completeChat } from "@/lib/ai/provider";
import { getProviderConfig } from "@/lib/ai/provider";
import { buildChatMessages, buildAnalysisMessages } from "@/modules/ai-journal/prompt";
import { generateInsights, saveInsights } from "@/modules/ai-journal/insights";
import { buildJournalContext } from "@/modules/ai-journal/context";
import {
  clearAllConversations,
  deleteAIReview,
  deleteConversation,
  deleteGoal,
  dismissInsight,
  getConversationMessages,
  getOwnedConversation,
  getOwnedGoal,
  getUsageSnapshot,
  recordUsage,
  renameConversation,
} from "@/modules/ai-journal/data";
import { buildReviewData, generateReviewAISections } from "@/modules/ai-journal/reviews";
import { db } from "@/lib/db";
import type { AIPlanStatus } from "@prisma/client";

/**
 * AI journal server actions (Phase 08). Identity always comes from the
 * session; every read/write is ownership-scoped; AI features are gated by
 * AI_TUTOR_ACCESS (with a truthful unavailable state when no provider is
 * configured); usage is accounted per user; journal context is built ONLY
 * from Phase 07 deterministic engines.
 */

function periodRange(range: string, from?: string, to?: string): { range: "ALL" | "TODAY" | "WEEK" | "MONTH" | "CUSTOM"; from?: string; to?: string } {
  if (range === "CUSTOM" && from && to) return { range: "CUSTOM", from, to };
  if (range === "TODAY" || range === "WEEK" || range === "MONTH") return { range };
  return { range: "ALL" };
}

export async function sendChatMessageAction(input: {
  conversationId: string;
  question: string;
  range: string;
  from?: string;
  to?: string;
  accountId?: string;
  strategyId?: string;
  symbol?: string;
  session?: string;
}): Promise<ApiResult<{ messageId: string; providerUnavailable?: string; limitReached?: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/chat");
  const limiter = await rateLimit(`ai:chat:${user.id}`, API_RATE_LIMITS.aiChat);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many AI requests this hour — try again later.");

  if (!(await canAccessAiJournal(user))) {
    return fail("FORBIDDEN", "The AI journal assistant is part of the Pro plan — upgrade in Billing to use it.");
  }
  const usage = await getUsageSnapshot(user.id);
  if (usage.limitReached) {
    return fail("RATE_LIMITED", usage.reason ?? "AI usage limit reached.");
  }

  const question = input.question.trim().slice(0, 4000);
  if (question.length < 3) return fail("VALIDATION", "Ask a question about your journal (at least a few words).");

  const conversation = await getOwnedConversation(user.id, input.conversationId);
  if (!conversation) return fail("NOT_FOUND", "Conversation not found.");

  const context = await buildJournalContext(user.id, {
    ...periodRange(input.range, input.from, input.to),
    accountId: input.accountId,
    strategyId: input.strategyId,
    symbol: input.symbol,
    session: input.session,
    includeNotes: true,
  });

  // Persist the user message first (conversation history is never lost).
  await db.aIJournalMessage.create({
    data: { conversationId: conversation.id, userId: user.id, role: "USER", content: question },
    select: { id: true },
  });

  const history = await getConversationMessages(conversation.id);
  // The last row is the just-persisted question; keep the 8 turns before it.
  const previousTurns = history
    .slice(0, -1)
    .slice(-8)
    .map((message) => ({ role: message.role as "USER" | "ASSISTANT", content: message.content }));

  const outcome = await completeChat(buildChatMessages(context, previousTurns, question));

  if (!outcome.ok) {
    await recordUsage(user.id, { provider: getProviderConfig()?.provider ?? "none", model: getProviderConfig()?.model ?? "-", inputTokens: null, outputTokens: null, status: outcome.code === "RATE_LIMITED" ? "RATE_LIMITED" : "FAILED", kind: "chat" });
    // The user message stays; the failure is reported truthfully.
    await db.aIJournalConversation.update({ where: { id: conversation.id }, data: { updatedAt: new Date() }, select: { id: true } });
    return ok({ messageId: "", providerUnavailable: outcome.message });
  }

  const assistant = await db.aIJournalMessage.create({
    data: {
      conversationId: conversation.id,
      userId: user.id,
      role: "ASSISTANT",
      content: outcome.content,
      provider: outcome.provider,
      model: outcome.model,
      inputTokens: outcome.inputTokens,
      outputTokens: outcome.outputTokens,
      latencyMs: outcome.latencyMs,
      contextPeriod: context.periodLabel,
      contextNote: `${context.metrics.closedTrades} closed trade(s) in context; filters: ${JSON.stringify(context.filters)}`,
    },
    select: { id: true },
  });
  await recordUsage(user.id, { provider: outcome.provider, model: outcome.model, inputTokens: outcome.inputTokens, outputTokens: outcome.outputTokens, status: "SUCCESS", kind: "chat" });
  await db.aIJournalConversation.update({ where: { id: conversation.id }, data: { updatedAt: new Date() }, select: { id: true } });

  revalidatePath("/dashboard/ai-journal/chat");
  return ok({ messageId: assistant.id });
}

export async function createConversationAction(title?: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/chat");
  if (!(await canAccessAiJournal(user))) {
    return fail("FORBIDDEN", "The AI journal assistant is part of the Pro plan — upgrade in Billing to use it.");
  }
  const conversation = await db.aIJournalConversation.create({
    data: { userId: user.id, title: (title ?? "New conversation").slice(0, 80) },
    select: { id: true },
  });
  revalidatePath("/dashboard/ai-journal/chat");
  return ok(conversation);
}

export async function renameConversationAction(conversationId: string, title: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/chat");
  const trimmed = title.trim().slice(0, 80);
  if (trimmed.length < 2) return fail("VALIDATION", "Give the conversation a name (at least 2 characters).");
  return renameConversation(user.id, conversationId, trimmed);
}

export async function deleteConversationAction(conversationId: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/chat");
  return deleteConversation(user.id, conversationId);
}

export async function clearConversationsAction(): Promise<ApiResult<{ count: number }>> {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/chat");
  return clearAllConversations(user.id);
}

export async function setMessageFeedbackAction(messageId: string, rating: "UP" | "DOWN", comment?: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/chat");
  const message = await db.aIJournalMessage.findFirst({ where: { id: messageId, userId: user.id }, select: { id: true } });
  if (!message) return fail("NOT_FOUND", "Message not found.");
  const feedback = await db.aIJournalFeedback.upsert({
    where: { userId_messageId: { userId: user.id, messageId } },
    create: { messageId, userId: user.id, rating, comment: comment?.slice(0, 500) ?? null },
    update: { rating, comment: comment?.slice(0, 500) ?? null },
    select: { id: true },
  });
  return ok(feedback);
}

export async function generateInsightsAction(range: string, from?: string, to?: string): Promise<ApiResult<{ count: number; narrativeError?: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/insights");
  const limiter = await rateLimit(`ai:generate:${user.id}`, API_RATE_LIMITS.aiGenerate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many AI requests this hour — try again later.");
  if (!(await canAccessAiJournal(user))) {
    return fail("FORBIDDEN", "The AI journal assistant is part of the Pro plan — upgrade in Billing to use it.");
  }
  const usage = await getUsageSnapshot(user.id);
  if (usage.limitReached) return fail("RATE_LIMITED", usage.reason ?? "AI usage limit reached.");

  const period = periodRange(range, from, to);
  const filters = {
    ...period,
    from: period.range === "CUSTOM" && period.from ? new Date(`${period.from}T00:00:00Z`) : undefined,
    to: period.range === "CUSTOM" && period.to ? new Date(`${period.to}T23:59:59Z`) : undefined,
    range: period.range,
  };
  const { insights } = await generateInsights(user.id, filters);
  const count = await saveInsights(user.id, insights, null, null);

  // Optional AI narrative on the strongest insight (only over supplied facts).
  let narrativeError: string | undefined;
  const usage2 = await getUsageSnapshot(user.id);
  if (!usage2.limitReached && insights.length > 0) {
    const outcome = await completeChat(
      buildAnalysisMessages(
        insights.slice(0, 3).map((insight) => ({ title: insight.title, description: insight.description, evidence: insight.evidence })),
        "In 3-5 sentences, summarize what these recorded findings mean for the student's learning process. Facts only from the evidence; mark interpretation; no trade advice.",
      ),
    );
    if (outcome.ok) {
      const latest = await db.aIJournalInsight.findFirst({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, select: { id: true } });
      if (latest) {
        await db.aIJournalInsight.update({
          where: { id: latest.id },
          data: { narrative: outcome.content.slice(0, 3000), provider: outcome.provider, model: outcome.model },
        });
      }
      await recordUsage(user.id, { provider: outcome.provider, model: outcome.model, inputTokens: outcome.inputTokens, outputTokens: outcome.outputTokens, status: "SUCCESS", kind: "insights" });
    } else {
      await recordUsage(user.id, { provider: getProviderConfig()?.provider ?? "none", model: getProviderConfig()?.model ?? "-", inputTokens: null, outputTokens: null, status: "FAILED", kind: "insights" });
      narrativeError = outcome.message;
    }
  } else if (usage2.limitReached) {
    narrativeError = usage2.reason ?? undefined;
  }

  revalidatePath("/dashboard/ai-journal/insights");
  return ok({ count, narrativeError });
}

export async function dismissInsightAction(insightId: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/insights");
  return dismissInsight(user.id, insightId);
}

export async function generateReviewAction(
  periodType: "WEEKLY" | "MONTHLY" | "CUSTOM",
  startISO: string,
  endISO?: string,
): Promise<ApiResult<{ id: string; aiError?: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/reviews");
  const limiter = await rateLimit(`ai:generate:${user.id}`, API_RATE_LIMITS.aiGenerate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many AI requests this hour — try again later.");
  if (!(await canAccessAiJournal(user))) {
    return fail("FORBIDDEN", "The AI journal assistant is part of the Pro plan — upgrade in Billing to use it.");
  }
  const usage = await getUsageSnapshot(user.id);
  if (usage.limitReached) return fail("RATE_LIMITED", usage.reason ?? "AI usage limit reached.");

  if (!/^\d{4}-\d{2}-\d{2}$/.test(startISO)) return fail("VALIDATION", "Provide a valid period start date.");
  if (periodType === "CUSTOM" && (!endISO || !/^\d{4}-\d{2}-\d{2}$/.test(endISO))) {
    return fail("VALIDATION", "Custom periods require a valid end date.");
  }

  const data = await buildReviewData(user.id, periodType, startISO, endISO);
  const { sections, usage: tokenUsage, error } = await generateReviewAISections(user.id, data);

  const review = await db.aIJournalReview.create({
    data: {
      userId: user.id,
      periodType,
      periodStart: data.periodStart ? new Date(data.periodStart) : new Date(`${startISO}T00:00:00Z`),
      periodEnd: new Date(data.periodEnd),
      journalData: data as object,
      aiSections: sections as object,
      provider: sections.provider,
      model: sections.model,
      inputTokens: tokenUsage?.inputTokens ?? null,
      outputTokens: tokenUsage?.outputTokens ?? null,
    },
    select: { id: true },
  });
  if (tokenUsage) {
    await recordUsage(user.id, { provider: tokenUsage.provider, model: tokenUsage.model, inputTokens: tokenUsage.inputTokens, outputTokens: tokenUsage.outputTokens, status: "SUCCESS", kind: "review" });
  } else if (error) {
    await recordUsage(user.id, { provider: getProviderConfig()?.provider ?? "none", model: getProviderConfig()?.model ?? "-", inputTokens: null, outputTokens: null, status: "FAILED", kind: "review" });
  }

  revalidatePath("/dashboard/ai-journal/reviews");
  return ok({ id: review.id, aiError: error ?? undefined });
}

export async function deleteAIReviewAction(reviewId: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/reviews");
  return deleteAIReview(user.id, reviewId);
}

export async function saveGoalAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/goals");
  const limiter = await rateLimit(`ai:mutate:${user.id}`, API_RATE_LIMITS.aiMutate);
  if (!limiter.allowed) return { status: "error", message: "Too many changes — try again shortly." };

  const raw = Object.fromEntries(formData.entries());
  const goalId = typeof raw.goalId === "string" && raw.goalId ? raw.goalId : undefined;
  const title = String(raw.title ?? "").trim().slice(0, 120);
  const objective = String(raw.objective ?? "").trim().slice(0, 500);
  const completionCriteria = String(raw.completionCriteria ?? "").trim().slice(0, 500);
  const startDate = String(raw.startDate ?? "");
  const targetDate = String(raw.targetDate ?? "");
  if (title.length < 3) return { status: "error", message: "Give the goal a clear title (at least 3 characters)." };
  if (objective.length < 3) return { status: "error", message: "Describe the measurable objective." };
  if (completionCriteria.length < 3) return { status: "error", message: "Describe the completion criteria." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return { status: "error", message: "Provide a valid start date." };
  if (targetDate && !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return { status: "error", message: "Provide a valid target date." };

  if (goalId) {
    const owned = await getOwnedGoal(user.id, goalId);
    if (!owned) return { status: "error", message: "Goal not found." };
    await db.aIJournalGoal.update({
      where: { id: goalId },
      data: {
        title,
        description: String(raw.description ?? "").trim().slice(0, 2000) || null,
        startDate: new Date(`${startDate}T00:00:00Z`),
        targetDate: targetDate ? new Date(`${targetDate}T00:00:00Z`) : null,
        objective,
        completionCriteria,
        progressNotes: String(raw.progressNotes ?? "").trim().slice(0, 2000) || null,
      },
      select: { id: true },
    });
    revalidatePath("/dashboard/ai-journal/goals");
    return { status: "success", message: "Plan updated." };
  }

  await db.aIJournalGoal.create({
    data: {
      userId: user.id,
      title,
      description: String(raw.description ?? "").trim().slice(0, 2000) || null,
      startDate: new Date(`${startDate}T00:00:00Z`),
      targetDate: targetDate ? new Date(`${targetDate}T00:00:00Z`) : null,
      objective,
      completionCriteria,
      status: "ACTIVE",
      progressNotes: String(raw.progressNotes ?? "").trim().slice(0, 2000) || null,
    },
    select: { id: true },
  });
  revalidatePath("/dashboard/ai-journal/goals");
  return { status: "success", message: "Plan created." };
}

export async function setGoalStatusAction(goalId: string, status: AIPlanStatus): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/goals");
  const owned = await getOwnedGoal(user.id, goalId);
  if (!owned) return fail("NOT_FOUND", "Goal not found.");
  await db.aIJournalGoal.update({ where: { id: goalId }, data: { status, completedAt: status === "COMPLETED" ? new Date() : null }, select: { id: true } });
  revalidatePath("/dashboard/ai-journal/goals");
  return ok({ id: goalId });
}

export async function deleteGoalAction(goalId: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/goals");
  return deleteGoal(user.id, goalId);
}

export { getUsageSnapshot };
