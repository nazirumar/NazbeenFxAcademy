import "server-only";
import { db } from "@/lib/db";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { recordActivity } from "@/lib/activity";
import { studySessionSchema } from "@/modules/auth/schemas";
import { fail, ok, type ApiResult } from "@/types/api";
import type { Prisma } from "@prisma/client";
import { z } from "zod";

/**
 * Study-session services with anti-inflation guarantees.
 *
 * The client tracker only counts seconds while the tab is visible and posts
 * chunks every few minutes. The server independently enforces:
 *  - duration clamp: 30 s minimum, 3600 s (1 h) maximum per request
 *  - recency: startedAt must be in the past and no older than 1 hour
 *  - daily cap: at most 8 hours of tracked study per UTC day
 *  - frequency: at most 40 requests/hour per user (rate limit)
 *
 * Everything displayed on the dashboard (study time, weekly chart, goal
 * progress) derives from these clamped, capped rows — arbitrary requests
 * cannot inflate learning statistics.
 */

export type StudySessionDTO = Prisma.StudySessionGetPayload<object>;

export const STUDY_LIMITS = {
  minDurationSeconds: 30,
  maxDurationSeconds: 3600,
  maxAgeHours: 1,
  dailyCapSeconds: 8 * 60 * 60,
} as const;

export async function recordStudySession(
  userId: string,
  raw: unknown,
): Promise<ApiResult<{ durationSeconds: number; clamped: boolean; dailyTotalSeconds: number }>> {
  const limit = await rateLimit(`study:${userId}`, API_RATE_LIMITS.studySession);
  if (!limit.allowed) {
    return fail("RATE_LIMITED", `Too many study reports. Try again in ${limit.retryAfterSeconds} seconds.`);
  }

  const parsed = studySessionSchema.safeParse(raw);
  if (!parsed.success) {
    return fail("VALIDATION", "Invalid study session payload.", zodFields(parsed.error));
  }

  const { startedAt, relatedCourseId } = parsed.data;
  const now = Date.now();
  const ageMs = now - startedAt.getTime();

  if (startedAt.getTime() > now) {
    return fail("VALIDATION", "Study sessions cannot start in the future.");
  }
  if (ageMs > STUDY_LIMITS.maxAgeHours * 60 * 60 * 1000) {
    return fail("VALIDATION", "Study session is too old to record.");
  }

  // Clamp — over-long or tiny reports are trimmed to the honest window.
  const clamped = Math.min(Math.max(parsed.data.durationSeconds, STUDY_LIMITS.minDurationSeconds), STUDY_LIMITS.maxDurationSeconds);
  const clampedStarted = new Date(Math.max(startedAt.getTime(), now - clamped * 1000));

  const dayStart = new Date();
  dayStart.setUTCHours(0, 0, 0, 0);

  const todayTotal = await db.studySession.aggregate({
    where: { userId, startedAt: { gte: dayStart } },
    _sum: { durationSeconds: true },
  });

  const alreadyToday = todayTotal._sum.durationSeconds ?? 0;
  if (alreadyToday >= STUDY_LIMITS.dailyCapSeconds) {
    return fail(
      "CONFLICT",
      "Daily study tracking limit reached (8 hours). The cap keeps learning statistics honest.",
    );
  }

  const accepted = Math.min(clamped, STUDY_LIMITS.dailyCapSeconds - alreadyToday);

  await db.studySession.create({
    data: {
      userId,
      startedAt: clampedStarted,
      endedAt: new Date(clampedStarted.getTime() + accepted * 1000),
      durationSeconds: accepted,
      activityType: "STUDY_SESSION_COMPLETED",
      relatedCourseId: relatedCourseId ?? null,
    },
  });

  await recordActivity({
    userId,
    activityType: "STUDY_SESSION_COMPLETED",
    description: `Studied for ${Math.round(accepted / 60)} minutes`,
    relatedEntityId: relatedCourseId ?? undefined,
    metadata: { durationSeconds: accepted },
  });

  return ok({ durationSeconds: accepted, clamped: accepted !== parsed.data.durationSeconds, dailyTotalSeconds: alreadyToday + accepted });
}

/** Sum of tracked study seconds since `since` (used by dashboard widgets). */
export async function totalStudySeconds(userId: string, since: Date): Promise<number> {
  const result = await db.studySession.aggregate({
    where: { userId, startedAt: { gte: since } },
    _sum: { durationSeconds: true },
  });
  return result._sum.durationSeconds ?? 0;
}

/** Per-day study seconds for the last N days (UTC day buckets). */
export async function dailyStudySeconds(
  userId: string,
  days: number,
): Promise<{ date: string; seconds: number }[]> {
  const since = new Date();
  since.setUTCHours(0, 0, 0, 0);
  since.setUTCDate(since.getUTCDate() - (days - 1));

  const rows = await db.studySession.findMany({
    where: { userId, startedAt: { gte: since } },
    select: { startedAt: true, durationSeconds: true },
  });

  // Bucket by UTC day.
  const byDay = new Map<string, number>();
  for (const row of rows) {
    const key = row.startedAt.toISOString().slice(0, 10);
    byDay.set(key, (byDay.get(key) ?? 0) + row.durationSeconds);
  }

  const series: { date: string; seconds: number }[] = [];
  for (let i = 0; i < days; i += 1) {
    const d = new Date(since);
    d.setUTCDate(since.getUTCDate() + i);
    const key = d.toISOString().slice(0, 10);
    series.push({ date: key, seconds: byDay.get(key) ?? 0 });
  }
  return series;
}

function zodFields(error: z.ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return fieldErrors;
}
