import "server-only";
import { db } from "@/lib/db";
import { createNotification } from "@/lib/notifications";
import { awardXp } from "@/modules/learning/xp";
import { getStreak } from "@/modules/learning/streaks";
import { logger } from "@/lib/logger";
import type { SessionUser } from "@/types/auth";
import type { GoalType, GoalStatus, Prisma } from "@prisma/client";

/**
 * Phase 12 student learning goals — extends the Phase 03 LearningGoal model
 * (no duplicate goal table). Typed goals carry goalType + ref + target and
 * their `currentValue` is COMPUTED from real learning events on demand and
 * cached on the row (with per-goal dedupe: progress sources are counted once
 * by construction — lesson completions, quiz passes, streak days, study
 * minutes are each pulled from a single authoritative table).
 *
 * Habit goals (LESSONS_PER_WEEK / STUDY_DAYS_PER_WEEK / MINUTES_PER_DAY)
 * measure a rolling window ending today; milestone goals (COMPLETE_COURSE_BY_
 * DATE / COMPLETE_PATH / IMPROVE_QUIZ_PERFORMANCE / PRACTISE_SKILL) measure a
 * 0/1 or continuous target toward a ref.
 */

const log = logger.child("learning:goals");

export type GoalResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT"; message: string };

export const GOAL_TYPES: { value: GoalType; label: string; unit: string; needsRef: boolean; defaultTarget: number }[] = [
  { value: "STUDY_DAYS_PER_WEEK", label: "Study days per week", unit: "days", needsRef: false, defaultTarget: 3 },
  { value: "LESSONS_PER_WEEK", label: "Lessons per week", unit: "lessons", needsRef: false, defaultTarget: 2 },
  { value: "MINUTES_PER_DAY", label: "Study minutes per day", unit: "minutes", needsRef: false, defaultTarget: 30 },
  { value: "COMPLETE_COURSE_BY_DATE", label: "Finish a course by a target date", unit: "course", needsRef: true, defaultTarget: 1 },
  { value: "COMPLETE_PATH", label: "Complete a learning path", unit: "path", needsRef: true, defaultTarget: 1 },
  { value: "IMPROVE_QUIZ_PERFORMANCE", label: "Improve quiz performance", unit: "quiz passes", needsRef: true, defaultTarget: 3 },
  { value: "PRACTISE_SKILL", label: "Practise a skill", unit: "evidence", needsRef: true, defaultTarget: 1 },
];

export interface GoalInput {
  title: string;
  description?: string | null;
  goalType: GoalType;
  targetValue: number;
  refType?: string | null;
  refId?: string | null;
  targetDate?: Date | null;
}

export async function createTypedGoal(actor: SessionUser, input: GoalInput): Promise<GoalResult<{ id: string }>> {
  if (input.title.trim().length < 4 || input.title.trim().length > 120) {
    return { ok: false, code: "VALIDATION", message: "Title must be 4-120 characters." };
  }
  if (!Number.isInteger(input.targetValue) || input.targetValue < 1 || input.targetValue > 1_000) {
    return { ok: false, code: "VALIDATION", message: "Target must be 1-1 000." };
  }
  const meta = GOAL_TYPES.find((type) => type.value === input.goalType);
  if (!meta) return { ok: false, code: "VALIDATION", message: "Unknown goal type." };
  if (meta.needsRef && (!input.refId || !input.refType)) {
    return { ok: false, code: "VALIDATION", message: "This goal type requires a selected course, path or skill." };
  }
  if (input.goalType === "COMPLETE_COURSE_BY_DATE" && input.refId) {
    const course = await db.course.findUnique({ where: { id: input.refId }, select: { id: true } });
    if (!course) return { ok: false, code: "VALIDATION", message: "Course not found." };
  }
  if (input.goalType === "COMPLETE_PATH" && input.refId) {
    const path = await db.learningPath.findUnique({ where: { id: input.refId }, select: { id: true } });
    if (!path) return { ok: false, code: "VALIDATION", message: "Learning path not found." };
  }
  if (input.goalType === "PRACTISE_SKILL" && input.refId) {
    const skill = await db.skill.findUnique({ where: { id: input.refId }, select: { id: true } });
    if (!skill) return { ok: false, code: "VALIDATION", message: "Skill not found." };
  }
  const goal = await db.learningGoal.create({
    data: {
      userId: actor.id,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      goalType: input.goalType,
      refType: input.refType ?? null,
      refId: input.refId ?? null,
      targetValue: input.targetValue,
      currentValue: 0,
      targetDate: input.targetDate ?? null,
      status: "ACTIVE",
    },
    select: { id: true },
  });
  return { ok: true, data: { id: goal.id } };
}

async function goalRefTitle(refType: string | null, refId: string | null): Promise<string | null> {
  if (!refType || !refId) return null;
  if (refType === "course") {
    const course = await db.course.findUnique({ where: { id: refId }, select: { title: true } });
    return course?.title ?? null;
  }
  if (refType === "path") {
    const path = await db.learningPath.findUnique({ where: { id: refId }, select: { title: true } });
    return path?.title ?? null;
  }
  if (refType === "skill") {
    const skill = await db.skill.findUnique({ where: { id: refId }, select: { name: true } });
    return skill?.name ?? null;
  }
  return null;
}

/**
 * Recomputes progress for one goal from real events and updates the cached
 * value; completes the goal (once) and awards XP when the target is reached.
 * Returns the updated value.
 */
export async function updateGoalProgress(userId: string, goalId: string, now: Date = new Date()): Promise<GoalResult<{ currentValue: number; completed: boolean }>> {
  const goal = await db.learningGoal.findFirst({ where: { id: goalId, userId }, select: {
    id: true, goalType: true, targetValue: true, refId: true, refType: true, status: true, title: true, targetMinutesPerDay: true, createdAt: true,
  } });
  if (!goal) return { ok: false, code: "NOT_FOUND", message: "Goal not found." };
  if (!goal.goalType || goal.status !== "ACTIVE") {
    return { ok: true, data: { currentValue: goal.targetValue ? (goal.status === "COMPLETED" ? goal.targetValue : 0) : 0, completed: goal.status === "COMPLETED" } };
  }

  let value = 0;
  const since = new Date(now.getTime() - 7 * 86_400_000);
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);

  switch (goal.goalType) {
    case "LESSONS_PER_WEEK": {
      value = await db.studentActivity.count({ where: { userId, activityType: "LESSON_COMPLETED", createdAt: { gte: since } } });
      break;
    }
    case "STUDY_DAYS_PER_WEEK": {
      const streak = await getStreak(userId, now);
      value = streak.qualifyingDays.filter((day) => day >= isoDay(since)).length;
      break;
    }
    case "MINUTES_PER_DAY": {
      const aggregate = await db.studySession.aggregate({
        where: { userId, startedAt: { gte: dayStart } },
        _sum: { durationSeconds: true },
      });
      value = Math.floor((aggregate._sum.durationSeconds ?? 0) / 60);
      break;
    }
    case "COMPLETE_COURSE_BY_DATE": {
      if (goal.refId) {
        const enrollment = await db.courseEnrollment.findUnique({
          where: { userId_courseId: { userId, courseId: goal.refId } },
          select: { progress: true, completedAt: true },
        });
        value = enrollment?.completedAt ? 1 : Math.round(((enrollment?.progress ?? 0) / 100) * (goal.targetValue ?? 1));
        value = Math.min(value, goal.targetValue ?? 1);
      }
      break;
    }
    case "COMPLETE_PATH": {
      if (goal.refId) {
        const enrollment = await db.learningPathEnrollment.findUnique({
          where: { userId_pathId: { userId, pathId: goal.refId } },
          select: { status: true, completedAt: true },
        });
        value = enrollment?.completedAt ? 1 : 0;
      }
      break;
    }
    case "IMPROVE_QUIZ_PERFORMANCE": {
      value = await db.quizAttempt.count({ where: { userId, passed: true, ...(goal.refId ? { quizId: goal.refId } : {}), submittedAt: { gte: goal.createdAt ?? since } } });
      break;
    }
    case "PRACTISE_SKILL": {
      if (goal.refId) {
        const state = await db.studentSkill.findUnique({
          where: { userId_skillId: { userId, skillId: goal.refId } },
          select: { mastery: true },
        });
        const rank: Record<string, number> = { NOT_STARTED: 0, LEARNING: 1, PRACTISING: 2, DEVELOPING: 3, DEMONSTRATED: 4 };
        value = rank[state?.mastery ?? "NOT_STARTED"] ?? 0;
      }
      break;
    }
  }

  const target = goal.targetValue ?? 1;
  const reached = value >= target;
  await db.learningGoal.update({
    where: { id: goal.id },
    data: {
      currentValue: Math.min(value, target),
      ...(reached && goal.status === "ACTIVE" ? { status: "COMPLETED", completedAt: now } : {}),
    },
    select: { id: true },
  });

  if (reached && goal.status === "ACTIVE") {
    await awardXp({ userId, eventType: "GOAL_COMPLETED", sourceType: "learningGoal", sourceId: goal.id, reason: `Goal completed: ${goal.title}` });
    await createNotification({
      userId,
      type: "LEARNING_GOALS",
      title: "Learning goal completed",
      message: `“${goal.title}” is complete — great consistency.`,
      actionUrl: "/dashboard/learning/goals",
    }).catch((error) => log.warn("goal notification failed", { error: String(error) }));
  }
  return { ok: true, data: { currentValue: Math.min(value, target), completed: reached && goal.status === "ACTIVE" } };
}

function isoDay(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export async function setGoalStatus(
  actor: SessionUser,
  goalId: string,
  status: GoalStatus,
): Promise<GoalResult<{ id: string }>> {
  const goal = await db.learningGoal.findFirst({ where: { id: goalId, userId: actor.id }, select: { id: true, status: true } });
  if (!goal) return { ok: false, code: "NOT_FOUND", message: "Goal not found." };
  if (goal.status === status) return { ok: false, code: "CONFLICT", message: `Goal is already ${status.toLowerCase()}.` };
  await db.learningGoal.update({
    where: { id: goal.id },
    data: {
      status,
      ...(status === "COMPLETED" ? { completedAt: new Date() } : {}),
      ...(["ACTIVE", "PAUSED"].includes(status) ? { completedAt: null } : {}),
    },
    select: { id: true },
  });
  return { ok: true, data: { id: goal.id } };
}

export async function listTypedGoals(userId: string, now: Date = new Date()): Promise<{
  goals: {
    id: string;
    title: string;
    description: string | null;
    goalType: GoalType | null;
    refTitle: string | null;
    targetValue: number | null;
    currentValue: number;
    status: GoalStatus;
    targetDate: Date | null;
    completedAt: Date | null;
    updatedAt: Date;
  }[];
}> {
  const goals = await db.learningGoal.findMany({
    where: { userId },
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
    take: 100,
  });
  const withRefs = await Promise.all(goals.map(async (goal) => ({
    id: goal.id,
    title: goal.title,
    description: goal.description,
    goalType: goal.goalType,
    refTitle: await goalRefTitle(goal.refType, goal.refId),
    targetValue: goal.targetValue,
    currentValue: goal.currentValue,
    status: goal.status,
    targetDate: goal.targetDate,
    completedAt: goal.completedAt,
    updatedAt: goal.updatedAt,
  })));
  return { goals: withRefs };
}

/** Expires ACTIVE dated goals past their target date (deterministic). */
export async function expireStaleGoals(now: Date = new Date()): Promise<number> {
  const result = await db.learningGoal.updateMany({
    where: { status: "ACTIVE", targetDate: { lt: now }, goalType: { in: ["COMPLETE_COURSE_BY_DATE"] } },
    data: { status: "EXPIRED" },
  });
  return result.count;
}

export async function updateTypedGoal(
  actor: SessionUser,
  input: { id: string; title: string; description?: string | null; targetValue?: number; targetDate?: Date | null },
): Promise<GoalResult<{ id: string }>> {
  const goal = await db.learningGoal.findFirst({ where: { id: input.id, userId: actor.id }, select: { id: true } });
  if (!goal) return { ok: false, code: "NOT_FOUND", message: "Goal not found." };
  if (input.title.trim().length < 4 || input.title.trim().length > 120) {
    return { ok: false, code: "VALIDATION", message: "Title must be 4-120 characters." };
  }
  await db.learningGoal.update({
    where: { id: goal.id },
    data: {
      title: input.title.trim(),
      description: input.description?.trim() || null,
      ...(input.targetValue !== undefined ? { targetValue: input.targetValue } : {}),
      ...(input.targetDate !== undefined ? { targetDate: input.targetDate } : {}),
    },
    select: { id: true },
  });
  return { ok: true, data: { id: goal.id } };
}

export async function deleteTypedGoal(actor: SessionUser, goalId: string): Promise<GoalResult<{ id: string }>> {
  const goal = await db.learningGoal.findFirst({ where: { id: goalId, userId: actor.id }, select: { id: true } });
  if (!goal) return { ok: false, code: "NOT_FOUND", message: "Goal not found." };
  await db.learningGoal.delete({ where: { id: goal.id } });
  return { ok: true, data: { id: goal.id } };
}

export type { Prisma };
