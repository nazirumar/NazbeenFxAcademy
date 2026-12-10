import "server-only";
import { db } from "@/lib/db";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { recordActivity } from "@/lib/activity";
import { createNotification } from "@/lib/notifications";
import { goalCreateSchema, goalUpdateSchema } from "@/modules/auth/schemas";
import { fail, ok, type ApiResult } from "@/types/api";
import type { Prisma } from "@prisma/client";
import { z } from "zod";

/**
 * Learning-goal services. Goals are education-focused (consistency, process,
 * risk awareness) — the platform never sets or rewards trading-performance
 * targets. All operations are scoped to the passed userId.
 */

export type LearningGoalDTO = Prisma.LearningGoalGetPayload<object>;

export async function listGoals(userId: string): Promise<LearningGoalDTO[]> {
  return db.learningGoal.findMany({
    where: { userId },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });
}

export async function createGoal(
  userId: string,
  raw: unknown,
): Promise<ApiResult<LearningGoalDTO>> {
  const limit = await rateLimit(`goals:create:${userId}`, API_RATE_LIMITS.goalMutate);
  if (!limit.allowed) {
    return fail("RATE_LIMITED", `Too many changes. Try again in ${limit.retryAfterSeconds} seconds.`);
  }

  const parsed = goalCreateSchema.safeParse(raw);
  if (!parsed.success) {
    return fail("VALIDATION", "Please fix the highlighted fields.", zodFields(parsed.error));
  }

  const goal = await db.learningGoal.create({
    data: {
      userId,
      title: parsed.data.title,
      description: parsed.data.description || null,
      targetMinutesPerDay: parsed.data.targetMinutesPerDay ?? null,
      targetDate: parsed.data.targetDate ?? null,
    },
  });

  return ok(goal);
}

export async function updateGoal(
  userId: string,
  goalId: string,
  raw: unknown,
): Promise<ApiResult<LearningGoalDTO>> {
  const limit = await rateLimit(`goals:update:${userId}`, API_RATE_LIMITS.goalMutate);
  if (!limit.allowed) {
    return fail("RATE_LIMITED", `Too many changes. Try again in ${limit.retryAfterSeconds} seconds.`);
  }

  const parsed = goalUpdateSchema.safeParse(raw);
  if (!parsed.success) {
    return fail("VALIDATION", "Please fix the highlighted fields.", zodFields(parsed.error));
  }

  const existing = await db.learningGoal.findFirst({ where: { id: goalId, userId } });
  if (!existing) return fail("NOT_FOUND", "Goal not found.");

  const data = parsed.data;
  const wasActive = existing.status === "ACTIVE";
  const nowCompleted = data.status === "COMPLETED";

  const goal = await db.learningGoal.update({
    where: { id: existing.id },
    data: {
      title: data.title ?? existing.title,
      description: data.description !== undefined ? data.description || null : existing.description,
      targetMinutesPerDay:
        data.targetMinutesPerDay !== undefined ? data.targetMinutesPerDay : existing.targetMinutesPerDay,
      targetDate: data.targetDate !== undefined ? data.targetDate : existing.targetDate,
      status: data.status ?? existing.status,
      completedAt: nowCompleted ? (existing.completedAt ?? new Date()) : data.status === "ACTIVE" ? null : existing.completedAt,
    },
  });

  if (wasActive && nowCompleted) {
    await recordActivity({
      userId,
      activityType: "GOAL_COMPLETED",
      description: `Learning goal completed: ${goal.title}`,
      relatedEntityId: goal.id,
    });
    await createNotification({
      userId,
      type: "LEARNING_GOALS",
      title: "Learning goal completed",
      message: `You marked “${goal.title}” as completed. Consistency beats intensity — consider setting the next one.`,
      actionUrl: "/dashboard/goals",
    });
  }

  return ok(goal);
}

export async function deleteGoal(userId: string, goalId: string): Promise<ApiResult<{ id: string }>> {
  const limit = await rateLimit(`goals:delete:${userId}`, API_RATE_LIMITS.goalMutate);
  if (!limit.allowed) {
    return fail("RATE_LIMITED", `Too many changes. Try again in ${limit.retryAfterSeconds} seconds.`);
  }

  const existing = await db.learningGoal.findFirst({ where: { id: goalId, userId } });
  if (!existing) return fail("NOT_FOUND", "Goal not found.");

  await db.learningGoal.delete({ where: { id: existing.id } });
  return ok({ id: existing.id });
}

function zodFields(error: z.ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return fieldErrors;
}
