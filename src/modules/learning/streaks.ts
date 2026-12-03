import "server-only";
import { db } from "@/lib/db";
import { isValidTimezone } from "@/modules/live/time";
import { computeStreak, MIN_QUALIFYING_STUDY_SECONDS, type StreakEvent } from "@/modules/learning/streaks-core";

/**
 * Streak service — gathers REAL qualifying events from the source tables and
 * caches the deterministic result in StudentStreak. Recalculation is safe to
 * run on every dashboard visit (bounded queries) and always converges to the
 * same value for the same data — late-arriving or duplicate events are
 * absorbed by recomputation.
 */

const EVENT_LOOKBACK_DAYS = 365;
const STUDY_SESSION_MIN = MIN_QUALIFYING_STUDY_SECONDS;

async function collectEvents(userId: string, since: Date): Promise<StreakEvent[]> {
  const [lessonEvents, quizEvents, studyEvents] = await Promise.all([
    db.studentActivity.findMany({
      where: { userId, activityType: "LESSON_COMPLETED", createdAt: { gte: since } },
      select: { createdAt: true },
      take: 2000,
    }),
    db.quizAttempt.findMany({
      where: { userId, passed: true, submittedAt: { gte: since } },
      select: { submittedAt: true },
      take: 2000,
    }),
    db.studySession.findMany({
      where: { userId, durationSeconds: { gte: STUDY_SESSION_MIN }, startedAt: { gte: since } },
      select: { startedAt: true, durationSeconds: true },
      take: 2000,
    }),
  ]);
  const events: StreakEvent[] = [
    ...lessonEvents.map((row) => ({ at: row.createdAt, source: "lesson" as const })),
    ...quizEvents.flatMap((row) => (row.submittedAt ? [{ at: row.submittedAt, source: "quiz" as const }] : [])),
    ...studyEvents.map((row) => ({ at: row.startedAt, source: "study" as const })),
  ];
  return events;
}

/**
 * Recomputes and persists the student's streak. Returns the full result plus
 * the qualifying calendar for the study-streak page.
 */
export async function recalculateStreak(userId: string, timezoneInput?: string, now: Date = new Date()) {
  const preference = await db.userPreference.findUnique({ where: { userId }, select: { timezone: true } });
  const timezone = timezoneInput && isValidTimezone(timezoneInput)
    ? timezoneInput
    : (preference?.timezone && isValidTimezone(preference.timezone) ? preference.timezone : "UTC");

  const since = new Date(now.getTime() - EVENT_LOOKBACK_DAYS * 86_400_000);
  const events = await collectEvents(userId, since);
  const result = computeStreak(events, timezone, now);

  const cached = await db.studentStreak.upsert({
    where: { userId },
    create: {
      userId,
      timezone,
      currentStreak: result.currentStreak,
      longestStreak: result.longestStreak,
      lastQualifyingDay: result.lastQualifyingDay,
    },
    update: {
      timezone,
      currentStreak: result.currentStreak,
      longestStreak: result.longestStreak,
      lastQualifyingDay: result.lastQualifyingDay,
    },
    select: { id: true },
  });
  void cached;
  return { ...result, timezone };
}

export async function getStreak(userId: string, now: Date = new Date()) {
  return recalculateStreak(userId, undefined, now);
}

/** Study calendar for the last N days (for the streak page heat map). */
export async function getStudyCalendar(userId: string, days = 84, now: Date = new Date()) {
  const streak = await getStreak(userId, now);
  const since = new Date(now.getTime() - days * 86_400_000);
  const events = await collectEvents(userId, since);
  const bySource: Record<string, number> = { lesson: 0, quiz: 0, study: 0 };
  for (const event of events) bySource[event.source] = (bySource[event.source] ?? 0) + 1;
  return {
    ...streak,
    calendar: streak.qualifyingDays.slice(-days),
    eventCounts: bySource,
  };
}
