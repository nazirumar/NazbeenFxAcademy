"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { fail, ok, type ApiResult } from "@/types/api";
import { enrollInPath, withdrawFromPath } from "@/modules/learning/paths";
import { updateGoalProgress, createTypedGoal, setGoalStatus, updateTypedGoal, deleteTypedGoal, GOAL_TYPES } from "@/modules/learning/goals";
import { setRecommendationStatus } from "@/modules/learning/recommendations";
import { explainRecommendation, summarizeProgress } from "@/modules/learning/explain";
import { evaluateAchievements } from "@/modules/learning/achievements";
import { getStreak } from "@/modules/learning/streaks";
import type { GoalType } from "@prisma/client";

/** Phase 12 student server actions — identity from the session; services own
 * authorization and validation. Rate-limited per action class. */

const goalTypeValues = GOAL_TYPES.map((type) => type.value) as [GoalType, ...GoalType[]];
const createGoalSchema = z.object({
  title: z.string().trim().min(4).max(120),
  description: z.string().trim().max(500).optional().nullable(),
  goalType: z.enum(goalTypeValues),
  targetValue: z.number().int().min(1).max(1000),
  refType: z.string().trim().max(20).optional().nullable(),
  refId: z.string().trim().max(40).optional().nullable(),
  targetDate: z.string().optional().nullable(),
});

export async function enrollInPathAction(pathId: string): Promise<ApiResult<{ enrolled: boolean }>> {
  const user = await requireAuthenticatedUser("/dashboard/learning/roadmap");
  const limiter = await rateLimit(`learning:mutate:${user.id}`, API_RATE_LIMITS.liveMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many changes — try again shortly.");
  const result = await enrollInPath(user, pathId, "SELF");
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/dashboard/learning");
  revalidatePath("/dashboard/learning/roadmap");
  return ok(result.data);
}

export async function withdrawFromPathAction(pathId: string): Promise<ApiResult<{ withdrawn: boolean }>> {
  const user = await requireAuthenticatedUser("/dashboard/learning/roadmap");
  const limiter = await rateLimit(`learning:mutate:${user.id}`, API_RATE_LIMITS.liveMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many changes — try again shortly.");
  const result = await withdrawFromPath(user, pathId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/dashboard/learning/roadmap");
  return ok(result.data);
}

export async function createGoalAction(input: z.infer<typeof createGoalSchema>): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/learning/goals");
  const limiter = await rateLimit(`learning:goals:${user.id}`, API_RATE_LIMITS.liveMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many changes — try again shortly.");
  const parsed = createGoalSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION", parsed.error.issues[0]?.message ?? "Check the goal fields.");
  const result = await createTypedGoal(user, {
    title: parsed.data.title,
    description: parsed.data.description ?? null,
    goalType: parsed.data.goalType,
    targetValue: parsed.data.targetValue,
    refType: parsed.data.refType ?? null,
    refId: parsed.data.refId ?? null,
    targetDate: parsed.data.targetDate ? new Date(parsed.data.targetDate) : null,
  });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/dashboard/learning/goals");
  return ok(result.data);
}

export async function refreshGoalAction(goalId: string): Promise<ApiResult<{ currentValue: number; completed: boolean }>> {
  const user = await requireAuthenticatedUser("/dashboard/learning/goals");
  const result = await updateGoalProgress(user.id, goalId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/dashboard/learning/goals");
  return ok(result.data);
}

export async function setGoalStatusAction(input: { goalId: string; status: "ACTIVE" | "PAUSED" | "COMPLETED" | "CANCELLED" }): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/learning/goals");
  const limiter = await rateLimit(`learning:goals:${user.id}`, API_RATE_LIMITS.liveMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many changes — try again shortly.");
  const result = await setGoalStatus(user, input.goalId, input.status);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/dashboard/learning/goals");
  return ok(result.data);
}

export async function updateGoalAction(input: { id: string; title: string; description?: string | null; targetValue?: number; targetDate?: string | null }): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/learning/goals");
  if (input.title.trim().length < 4) return fail("VALIDATION", "Title must be at least 4 characters.");
  const result = await updateTypedGoal(user, {
    id: input.id,
    title: input.title,
    description: input.description ?? null,
    targetValue: input.targetValue,
    targetDate: input.targetDate ? new Date(input.targetDate) : null,
  });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/dashboard/learning/goals");
  return ok(result.data);
}

export async function deleteGoalAction(goalId: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/learning/goals");
  const result = await deleteTypedGoal(user, goalId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/dashboard/learning/goals");
  return ok(result.data);
}

export async function dismissRecommendationAction(recommendationId: string): Promise<ApiResult<{ ok: boolean }>> {
  const user = await requireAuthenticatedUser("/dashboard/learning");
  const limiter = await rateLimit(`learning:mutate:${user.id}`, API_RATE_LIMITS.liveMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many changes — try again shortly.");
  const result = await setRecommendationStatus(user.id, recommendationId, "DISMISSED");
  if (!result.ok) return fail("NOT_FOUND", result.message ?? "Recommendation not found.");
  revalidatePath("/dashboard/learning");
  return ok({ ok: true });
}

export async function completeRecommendationAction(recommendationId: string): Promise<ApiResult<{ ok: boolean }>> {
  const user = await requireAuthenticatedUser("/dashboard/learning");
  const result = await setRecommendationStatus(user.id, recommendationId, "COMPLETED");
  if (!result.ok) return fail("NOT_FOUND", result.message ?? "Recommendation not found.");
  revalidatePath("/dashboard/learning");
  return ok({ ok: true });
}

export async function explainRecommendationAction(recommendationId: string): Promise<ApiResult<{ explanation: string; generated: boolean; reason?: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/learning");
  const limiter = await rateLimit(`learning:ai:${user.id}`, API_RATE_LIMITS.aiChat ?? API_RATE_LIMITS.liveMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many requests — try again shortly.");
  const result = await explainRecommendation(user, recommendationId);
  if (!result.ok) return fail(result.code as "NOT_FOUND", result.message);
  return ok(result.data);
}

export async function summarizeProgressAction(): Promise<ApiResult<{ explanation: string; generated: boolean; reason?: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/learning");
  const limiter = await rateLimit(`learning:ai:${user.id}`, API_RATE_LIMITS.aiChat ?? API_RATE_LIMITS.liveMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many requests — try again shortly.");
  const [streak, goalList] = await Promise.all([
    getStreak(user.id),
    import("@/modules/learning/goals").then(({ listTypedGoals }) => listTypedGoals(user.id)),
  ]);
  const { getLearningAnalytics } = await import("@/modules/learning/analytics");
  const analytics = await getLearningAnalytics(user);
  const result = await summarizeProgress(user, {
    lessonsCompleted: analytics.lessonsCompleted,
    quizPassRate: analytics.quizPassRate,
    streakDays: streak.currentStreak,
    xpTotal: analytics.xp.total,
    goalsActive: goalList.goals.filter((goal) => goal.status === "ACTIVE").length,
  });
  if (!result.ok) return fail(result.code as "NOT_FOUND", result.message);
  return ok(result.data);
}

export async function refreshAchievementsAction(): Promise<ApiResult<{ earned: { slug: string; name: string }[] }>> {
  const user = await requireAuthenticatedUser("/dashboard/learning/achievements");
  const result = await evaluateAchievements(user.id);
  if (result.earned.length > 0) revalidatePath("/dashboard/learning/achievements");
  return ok(result);
}
