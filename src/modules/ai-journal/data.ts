import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { fail, ok, type ApiResult } from "@/types/api";
import { getProviderConfig } from "@/lib/ai/provider";

/**
 * AI journal data access (Phase 08) — every query is scoped by userId.
 * Ownership checks return 404-shaped failures so foreign records are
 * indistinguishable from missing ones.
 */

export async function listConversations(userId: string) {
  return db.aIJournalConversation.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    include: { messages: { orderBy: { createdAt: "asc" }, take: 1, select: { content: true } } },
  });
}

export async function getOwnedConversation(userId: string, conversationId: string) {
  return db.aIJournalConversation.findFirst({ where: { id: conversationId, userId } });
}

export async function getConversationMessages(conversationId: string) {
  return db.aIJournalMessage.findMany({
    where: { conversationId },
    orderBy: { createdAt: "asc" },
    include: { feedback: { select: { rating: true, comment: true } } },
  });
}

export async function renameConversation(userId: string, conversationId: string, title: string): Promise<ApiResult<{ id: string }>> {
  const owned = await getOwnedConversation(userId, conversationId);
  if (!owned) return fail("NOT_FOUND", "Conversation not found.");
  await db.aIJournalConversation.update({ where: { id: conversationId }, data: { title: title.slice(0, 80) }, select: { id: true } });
  return ok({ id: conversationId });
}

export async function deleteConversation(userId: string, conversationId: string): Promise<ApiResult<{ id: string }>> {
  const owned = await getOwnedConversation(userId, conversationId);
  if (!owned) return fail("NOT_FOUND", "Conversation not found.");
  await db.aIJournalConversation.delete({ where: { id: conversationId } }); // messages cascade
  return ok({ id: conversationId });
}

export async function clearAllConversations(userId: string): Promise<ApiResult<{ count: number }>> {
  const result = await db.aIJournalConversation.deleteMany({ where: { userId } });
  return ok({ count: result.count });
}

export async function listInsights(userId: string) {
  return db.aIJournalInsight.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}

export async function dismissInsight(userId: string, insightId: string): Promise<ApiResult<{ id: string }>> {
  const owned = await db.aIJournalInsight.findFirst({ where: { id: insightId, userId }, select: { id: true } });
  if (!owned) return fail("NOT_FOUND", "Insight not found.");
  await db.aIJournalInsight.update({ where: { id: insightId }, data: { status: "DISMISSED" }, select: { id: true } });
  return ok({ id: insightId });
}

export async function listAIReviews(userId: string) {
  return db.aIJournalReview.findMany({
    where: { userId },
    orderBy: { periodStart: "desc" },
    take: 50,
  });
}

export async function getOwnedAIReview(userId: string, reviewId: string) {
  return db.aIJournalReview.findFirst({ where: { id: reviewId, userId } });
}

export async function deleteAIReview(userId: string, reviewId: string): Promise<ApiResult<{ id: string }>> {
  const owned = await getOwnedAIReview(userId, reviewId);
  if (!owned) return fail("NOT_FOUND", "Review not found.");
  await db.aIJournalReview.delete({ where: { id: reviewId }, select: { id: true } });
  return ok({ id: reviewId });
}

export async function listGoals(userId: string) {
  return db.aIJournalGoal.findMany({
    where: { userId, status: { not: "ARCHIVED" } },
    orderBy: { createdAt: "desc" },
  });
}

export async function getOwnedGoal(userId: string, goalId: string) {
  return db.aIJournalGoal.findFirst({ where: { id: goalId, userId } });
}

export async function deleteGoal(userId: string, goalId: string): Promise<ApiResult<{ id: string }>> {
  const owned = await getOwnedGoal(userId, goalId);
  if (!owned) return fail("NOT_FOUND", "Goal not found.");
  await db.aIJournalGoal.delete({ where: { id: goalId }, select: { id: true } });
  return ok({ id: goalId });
}

// ---------------------------------------------------------------------------
// Usage accounting — per-user daily request limit and optional monthly tokens
// ---------------------------------------------------------------------------

export interface UsageSnapshot {
  providerConfigured: boolean;
  dailyRequestsUsed: number;
  dailyRequestLimit: number;
  monthlyTokensUsed: number;
  monthlyTokenLimit: number | null;
  limitReached: boolean;
  reason: string | null;
}

const startOfDay = (): Date => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
};

const startOfMonth = (): Date => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
};

/** Checks the caller's usage against the configurable limits. */
export async function getUsageSnapshot(userId: string): Promise<UsageSnapshot> {
  const config = getProviderConfig();
  if (!config) {
    return {
      providerConfigured: false,
      dailyRequestsUsed: 0,
      dailyRequestLimit: 0,
      monthlyTokensUsed: 0,
      monthlyTokenLimit: null,
      limitReached: false,
      reason: null,
    };
  }
  const [dayCount, dayTokens] = await Promise.all([
    db.aIUsageRecord.count({ where: { userId, createdAt: { gte: startOfDay() }, status: "SUCCESS" } }),
    config.monthlyTokenLimit
      ? db.aIUsageRecord.aggregate({
          where: { userId, createdAt: { gte: startOfMonth() } },
          _sum: { inputTokens: true, outputTokens: true },
        })
      : null,
  ]);
  const monthlyTokensUsed = dayTokens
    ? (dayTokens._sum.inputTokens ?? 0) + (dayTokens._sum.outputTokens ?? 0)
    : 0;
  if (dayCount >= config.dailyRequestLimit) {
    return {
      providerConfigured: true,
      dailyRequestsUsed: dayCount,
      dailyRequestLimit: config.dailyRequestLimit,
      monthlyTokensUsed,
      monthlyTokenLimit: config.monthlyTokenLimit,
      limitReached: true,
      reason: `Daily AI request limit reached (${config.dailyRequestLimit}/day) — try again tomorrow. Your journal and deterministic analytics remain fully available.`,
    };
  }
  if (config.monthlyTokenLimit && monthlyTokensUsed >= config.monthlyTokenLimit) {
    return {
      providerConfigured: true,
      dailyRequestsUsed: dayCount,
      dailyRequestLimit: config.dailyRequestLimit,
      monthlyTokensUsed,
      monthlyTokenLimit: config.monthlyTokenLimit,
      limitReached: true,
      reason: "Monthly AI token limit reached — try again next month. Your journal and deterministic analytics remain fully available.",
    };
  }
  return {
    providerConfigured: true,
    dailyRequestsUsed: dayCount,
    dailyRequestLimit: config.dailyRequestLimit,
    monthlyTokensUsed,
    monthlyTokenLimit: config.monthlyTokenLimit,
    limitReached: false,
    reason: null,
  };
}

/** Records one AI usage event (never stores prompt content). */
export async function recordUsage(
  userId: string,
  usage: { provider: string; model: string; inputTokens: number | null; outputTokens: number | null; status: "SUCCESS" | "FAILED" | "RATE_LIMITED"; kind: string },
): Promise<void> {
  await db.aIUsageRecord.create({
    data: {
      userId,
      provider: usage.provider,
      model: usage.model,
      inputTokens: usage.inputTokens ?? 0,
      outputTokens: usage.outputTokens ?? 0,
      status: usage.status,
      kind: usage.kind,
    },
    select: { id: true },
  });
}

export type { Prisma };
