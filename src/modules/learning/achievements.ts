import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { hasPermission } from "@/modules/auth/roles";
import { awardXp } from "@/modules/learning/xp";
import { getStreak } from "@/modules/learning/streaks";
import { logger } from "@/lib/logger";
import type { SessionUser } from "@/types/auth";
import type { Prisma } from "@prisma/client";

/**
 * Phase 12 achievements.
 *
 * Criteria are DECLARATIVE (`{ metric, threshold }`) — admins configure
 * numbers, never code. Evaluation runs server-side against real source
 * records; awards dedupe via the unique (user, achievement) constraint and
 * `earnedAt` is immutable. XP rewards route through the ledger with a unique
 * idempotency key per award.
 */

const log = logger.child("learning:achievements");

export type AchievementResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT"; message: string };

export const METRICS = ["lessonsCompleted", "quizzesPassed", "coursesCompleted", "streakDays", "goalsCompleted", "pathsEnrolled", "riskLessonsCompleted"] as const;
export type AchievementMetric = (typeof METRICS)[number];

export interface AchievementCriteria {
  metric: AchievementMetric;
  threshold: number;
}

export function parseAchievementCriteria(raw: Prisma.JsonValue): AchievementCriteria | null {
  const value = raw as Partial<AchievementCriteria> | null;
  if (!value || !METRICS.includes(value.metric as AchievementMetric)) return null;
  const threshold = Number(value.threshold);
  if (!Number.isInteger(threshold) || threshold < 1 || threshold > 1_000_000) return null;
  return { metric: value.metric as AchievementMetric, threshold };
}

/** Real metric values for one user — every number comes from source records. */
export async function currentMetrics(userId: string): Promise<Record<AchievementMetric, number>> {
  const [lessonsCompleted, quizzesPassed, coursesCompleted, streak, goalsCompleted, pathsEnrolled, riskLessonsCompleted] = await Promise.all([
    db.lessonProgress.count({ where: { userId, status: "COMPLETED" } }),
    db.quizAttempt.count({ where: { userId, passed: true } }),
    db.courseEnrollment.count({ where: { userId, status: "COMPLETED", completedAt: { not: null } } }),
    getStreak(userId).then((streak_) => streak_.currentStreak).catch(() => 0),
    db.learningGoal.count({ where: { userId, status: "COMPLETED", completedAt: { not: null } } }),
    db.learningPathEnrollment.count({ where: { userId, status: { in: ["ACTIVE", "COMPLETED"] } } }),
    // Risk-management learning: completed lessons whose course title/category
    // or lesson title mentions risk (deterministic, verifiable).
    db.lessonProgress.count({
      where: {
        userId,
        status: "COMPLETED",
        lesson: {
          OR: [
            { title: { contains: "risk", mode: "insensitive" } },
            { course: { OR: [{ title: { contains: "risk", mode: "insensitive" } }, { category: { name: { contains: "risk", mode: "insensitive" } } }] } },
          ],
        },
      },
    }),
  ]);
  return { lessonsCompleted, quizzesPassed, coursesCompleted, streakDays: streak, goalsCompleted, pathsEnrolled, riskLessonsCompleted };
}

/**
 * Evaluates ALL active achievements for a user and grants newly earned ones.
 * Called opportunistically after learning events and from the achievements
 * page. Never fabricates: only real metric counts decide.
 */
export async function evaluateAchievements(userId: string): Promise<{ earned: { slug: string; name: string }[] }> {
  const metrics = await currentMetrics(userId);
  const achievements = await db.achievement.findMany({ where: { isActive: true, isPublished: true }, select: { id: true, slug: true, name: true, criteria: true, xpReward: true } });
  const alreadyEarned = await db.studentAchievement.findMany({ where: { userId }, select: { achievementId: true }, });
  const earnedSet = new Set(alreadyEarned.map((row) => row.achievementId));

  const earned: { slug: string; name: string }[] = [];
  for (const achievement of achievements) {
    if (earnedSet.has(achievement.id)) continue;
    const criteria = parseAchievementCriteria(achievement.criteria);
    if (!criteria) continue;
    const value = metrics[criteria.metric];
    if (!Number.isFinite(value) || value < criteria.threshold) continue;
    try {
      await db.studentAchievement.create({
        data: {
          userId,
          achievementId: achievement.id,
          progressSnapshot: { metric: criteria.metric, value, threshold: criteria.threshold } as Prisma.InputJsonValue,
        },
        select: { id: true },
      });
      earned.push({ slug: achievement.slug, name: achievement.name });
      if (achievement.xpReward > 0) {
        await awardXp({
          userId,
          eventType: "ACHIEVEMENT_AWARD",
          sourceType: "achievement",
          sourceId: achievement.id,
          reason: `Achievement earned: ${achievement.name}`,
        });
      }
    } catch (error) {
      // P2002 = concurrent duplicate award — the winner already recorded it.
      if ((error as { code?: string }).code !== "P2002" && !String(error).includes("Unique constraint")) log.error("achievement award failed", { error: String(error) });
    }
  }
  return { earned };
}

/** Achievement gallery for a student (earned + locked with progress). */
export async function achievementGallery(userId: string): Promise<{
  earned: { slug: string; name: string; description: string; icon: string; category: string; rarityLabel: string | null; earnedAt: Date }[];
  locked: { slug: string; name: string; description: string; icon: string; category: string; criteria: AchievementCriteria; current: number; percent: number }[];
}> {
  const [achievements, earnedRows, metrics] = await Promise.all([
    db.achievement.findMany({ where: { isActive: true, isPublished: true }, orderBy: { createdAt: "asc" } }),
    db.studentAchievement.findMany({
      where: { userId },
      include: { achievement: { select: { slug: true, name: true, description: true, icon: true, category: true, rarityLabel: true } } },
      orderBy: { earnedAt: "desc" },
    }),
    currentMetrics(userId),
  ]);
  const earnedBySlug = new Map(earnedRows.map((row) => [row.achievement.slug, row]));
  const earned: { slug: string; name: string; description: string; icon: string; category: string; rarityLabel: string | null; earnedAt: Date }[] = [];
  const locked: { slug: string; name: string; description: string; icon: string; category: string; criteria: AchievementCriteria; current: number; percent: number }[] = [];
  for (const achievement of achievements) {
    const criteria = parseAchievementCriteria(achievement.criteria);
    if (!criteria) continue;
    const earnedRow = earnedBySlug.get(achievement.slug);
    if (earnedRow) {
      earned.push({
        slug: achievement.slug,
        name: achievement.name,
        description: achievement.description,
        icon: achievement.icon,
        category: achievement.category,
        rarityLabel: achievement.rarityLabel,
        earnedAt: earnedRow.earnedAt,
      });
    } else {
      const current = metrics[criteria.metric];
      locked.push({
        slug: achievement.slug,
        name: achievement.name,
        description: achievement.description,
        icon: achievement.icon,
        category: achievement.category,
        criteria,
        current,
        percent: Math.min(100, Math.round((current / criteria.threshold) * 100)),
      });
    }
  }
  return { earned, locked: locked.sort((a, b) => b.percent - a.percent) };
}

/** Achievement CRUD (admin) — criteria validated, never executed. */
export async function upsertAchievement(
  actor: SessionUser,
  input: {
    id?: string;
    slug: string;
    name: string;
    description: string;
    icon: string;
    category: string;
    rarityLabel?: string | null;
    xpReward: number;
    metric: AchievementMetric;
    threshold: number;
    isActive?: boolean;
    isPublished?: boolean;
  },
): Promise<AchievementResult<{ id: string }>> {
  if (!hasPermission(actor as never, "learning-paths:manage")) {
    return { ok: false, code: "FORBIDDEN", message: "Learning management required." };
  }
  const slug = input.slug.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,50}$/.test(slug)) return { ok: false, code: "VALIDATION", message: "Slug must be 2-51 lowercase letters, numbers or dashes." };
  if (input.name.trim().length < 3 || input.name.trim().length > 80) return { ok: false, code: "VALIDATION", message: "Name must be 3-80 characters." };
  if (input.description.trim().length < 10) return { ok: false, code: "VALIDATION", message: "Description must be at least 10 characters." };
  if (input.icon.trim().length < 2 || input.icon.trim().length > 40) return { ok: false, code: "VALIDATION", message: "Icon identifier must be 2-40 characters." };
  if (!Number.isInteger(input.xpReward) || input.xpReward < 0 || input.xpReward > 10_000) {
    return { ok: false, code: "VALIDATION", message: "XP reward must be 0-10 000." };
  }
  if (!METRICS.includes(input.metric)) return { ok: false, code: "VALIDATION", message: `Metric must be one of: ${METRICS.join(", ")}.` };
  if (!Number.isInteger(input.threshold) || input.threshold < 1 || input.threshold > 1_000_000) {
    return { ok: false, code: "VALIDATION", message: "Threshold must be 1-1 000 000." };
  }
  const clash = await db.achievement.findUnique({ where: { slug }, select: { id: true } });
  if (clash && clash.id !== input.id) return { ok: false, code: "CONFLICT", message: "That slug is already in use." };
  const criteria = { metric: input.metric, threshold: input.threshold } as unknown as Prisma.InputJsonValue;
  const achievement = input.id
    ? await db.achievement.update({ where: { id: input.id }, data: {
        slug, name: input.name.trim(), description: input.description.trim(), icon: input.icon.trim(),
        category: input.category.trim(), rarityLabel: input.rarityLabel ?? null, xpReward: input.xpReward,
        criteria, isActive: input.isActive ?? true, isPublished: input.isPublished ?? true,
      }, select: { id: true } })
    : await db.achievement.create({ data: {
        slug, name: input.name.trim(), description: input.description.trim(), icon: input.icon.trim(),
        category: input.category.trim(), rarityLabel: input.rarityLabel ?? null, xpReward: input.xpReward,
        criteria, isActive: input.isActive ?? true, isPublished: input.isPublished ?? true,
      }, select: { id: true } });
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: input.id ? "learning.achievement.update" : "learning.achievement.create",
    targetType: "achievement",
    targetId: achievement.id,
    metadata: { slug, metric: input.metric, threshold: input.threshold },
  });
  return { ok: true, data: { id: achievement.id } };
}
