import "server-only";
import { completeChat, getProviderStatus } from "@/lib/ai/provider";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { SessionUser } from "@/types/auth";

/**
 * Phase 12 — OPTIONAL AI explanations via the existing provider adapter
 * (Phase 08/09). AI may EXPLAIN recommendations, skill assessments or a
 * progress summary. It NEVER computes progress, scores, mastery or streaks —
 * all deterministic numbers are produced by the learning services and passed
 * to the model as fixed context. Without a configured provider every call
 * returns an honest fallback and the dashboard remains fully functional.
 */

const log = logger.child("learning:explain");

export type ExplainResult =
  | { ok: true; data: { explanation: string; generated: true } }
  | { ok: true; data: { explanation: string; generated: false; reason: string } }
  | { ok: false; code: "NOT_FOUND" | "FORBIDDEN" | "VALIDATION"; message: string };

/** Explains one recommendation using only records the student owns. */
export async function explainRecommendation(actor: SessionUser, recommendationId: string): Promise<ExplainResult> {
  const row = await db.learningRecommendation.findFirst({
    where: { id: recommendationId, userId: actor.id },
    select: { kind: true, reason: true, refTitle: true, refType: true, refId: true },
  });
  if (!row) return { ok: false, code: "NOT_FOUND", message: "Recommendation not found." };

  const status = getProviderStatus();
  if (!status.configured) {
    return {
      ok: true,
      data: {
        generated: false,
        reason: "AI explanations are not configured on this deployment. The deterministic recommendation above still applies — it was computed from your real learning records.",
        explanation: row.reason,
      },
    };
  }

  // Fixed, verified context only — the model never invents evidence.
  const context: string[] = [
    `Recommendation type: ${row.kind}`,
    `Deterministic reason (computed from the student's records): ${row.reason}`,
    `Related item: ${row.refTitle} (${row.refType})`,
  ];
  if (row.refType === "quiz") {
    const attempts = await db.quizAttempt.findMany({
      where: { userId: actor.id, quizId: row.refId, status: "SUBMITTED" },
      select: { scorePercent: true, passed: true, submittedAt: true },
      orderBy: { submittedAt: "desc" },
      take: 3,
    });
    for (const attempt of attempts) {
      context.push(`Verified attempt: score ${attempt.scorePercent ?? "?"}%, passed: ${String(attempt.passed)}`);
    }
  } else if (row.refType === "skill") {
    const state = await db.studentSkill.findUnique({
      where: { userId_skillId: { userId: actor.id, skillId: row.refId } },
      select: { mastery: true, evidenceSummary: true },
    });
    if (state) context.push(`Verified skill state: ${state.mastery} — ${state.evidenceSummary ?? "no evidence summary"}`);
  }

  try {
    const completion = await completeChat([
      {
        role: "system",
        content:
          "You are the study coach of a forex education academy. Explain the given recommendation to the student in 2-4 sentences. " +
          "Use ONLY the verified facts provided. Never invent quiz scores, mastery levels, study time or trading outcomes. " +
          "Education, never financial advice.",
      },
      { role: "user", content: context.join("\n") },
    ], { maxOutputTokens: 400, temperature: 0.4 });
    if (!completion.ok) {
      return { ok: true, data: { generated: false, reason: "The AI provider could not be reached — the deterministic recommendation still applies.", explanation: row.reason } };
    }
    return { ok: true, data: { generated: true, explanation: completion.content.trim() } };
  } catch (error) {
    log.warn("explain failed", { error: String(error) });
    return { ok: true, data: { generated: false, reason: "AI explanation unavailable — the deterministic recommendation still applies.", explanation: row.reason } };
  }
}

/** Optional AI summary of the student's progress — deterministic numbers only. */
export async function summarizeProgress(actor: SessionUser, stats: {
  lessonsCompleted: number;
  quizPassRate: number;
  streakDays: number;
  xpTotal: number;
  goalsActive: number;
}): Promise<ExplainResult> {
  const status = getProviderStatus();
  if (!status.configured) {
    return {
      ok: true,
      data: {
        generated: false,
        reason: "AI summaries are not configured on this deployment. All figures below are computed directly from your records.",
        explanation: `You have completed ${stats.lessonsCompleted} lessons, passed ${stats.quizPassRate}% of submitted quizzes, hold a ${stats.streakDays}-day learning streak, earned ${stats.xpTotal} XP, and have ${stats.goalsActive} active goal(s).`,
      },
    };
  }
  try {
    const completion = await completeChat([
      {
        role: "system",
        content:
          "You are the study coach of a forex education academy. Summarize the student's learning progress in 2-3 sentences using ONLY the verified figures provided. Encourage consistency; never mention trading profits, losses or signals.",
      },
      {
        role: "user",
        content: `Verified figures: lessons completed ${stats.lessonsCompleted}; quiz pass rate ${stats.quizPassRate}%; current streak ${stats.streakDays} day(s); total XP ${stats.xpTotal}; active goals ${stats.goalsActive}.`,
      },
    ], { maxOutputTokens: 300, temperature: 0.4 });
    if (!completion.ok) {
      return { ok: true, data: { generated: false, reason: "The AI provider could not be reached.", explanation: `Lessons completed: ${stats.lessonsCompleted}. Quiz pass rate: ${stats.quizPassRate}%. Streak: ${stats.streakDays} day(s). XP: ${stats.xpTotal}.` } };
    }
    return { ok: true, data: { generated: true, explanation: completion.content.trim() } };
  } catch (error) {
    log.warn("summary failed", { error: String(error) });
    return { ok: true, data: { generated: false, reason: "AI summary unavailable.", explanation: `Lessons completed: ${stats.lessonsCompleted}. Quiz pass rate: ${stats.quizPassRate}%.` } };
  }
}
