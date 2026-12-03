/**
 * Phase 12 streak engine — PURE, deterministic, unit-testable.
 *
 * A qualifying learning day is produced ONLY by real learning events:
 *   - a lesson completion (StudentActivity LESSON_COMPLETED)
 *   - a passed quiz (QuizAttempt passed)
 *   - a qualifying study session (StudySession >= MIN_QUALIFYING_STUDY_SECONDS)
 * Opening the dashboard, refreshing, or merely logging in never counts.
 *
 * Days are computed in the STUDENT'S timezone via Intl so midnight boundaries
 * and DST shifts are handled by the platform's own calendar rules. Duplicate
 * events on one day collapse to a single qualifying day; late-arriving records
 * are handled by recomputation from the full source list.
 */

export const MIN_QUALIFYING_STUDY_SECONDS = 15 * 60;

export interface StreakEvent {
  /** UTC instant of the qualifying event. */
  at: Date;
  /** Source discriminator (for tests/debugging): lesson|quiz|study */
  source: "lesson" | "quiz" | "study";
}

/** Local calendar day key ("YYYY-MM-DD") in a timezone — DST-safe via Intl. */
export function dayKeyInZone(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Adds one calendar day to a day key (month/year rollover aware). */
export function nextDayKey(key: string): string {
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  date.setUTCDate(date.getUTCDate() + 1);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Subtracts one calendar day from a day key. */
export function prevDayKey(key: string): string {
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  date.setUTCDate(date.getUTCDate() - 1);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export interface StreakResult {
  currentStreak: number;
  longestStreak: number;
  lastQualifyingDay: string | null;
  /** Every qualifying day string (sorted ascending) — the study calendar. */
  qualifyingDays: string[];
}

/**
 * Computes streaks from an unordered event list. Current streak counts
 * consecutive days ending today or yesterday (a streak survives until the
 * day AFTER the last qualifying day passes); longer gaps break it.
 */
export function computeStreak(events: StreakEvent[], timezone: string, now: Date = new Date()): StreakResult {
  const days = new Set<string>();
  for (const event of events) {
    days.add(dayKeyInZone(event.at, timezone));
  }
  const qualifyingDays = [...days].sort();

  let longest = 0;
  let run = 0;
  let previous: string | null = null;
  for (const day of qualifyingDays) {
    run = previous !== null && nextDayKey(previous) === day ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = day;
  }

  const today = dayKeyInZone(now, timezone);
  const yesterday = prevDayKey(today);
  let current = 0;
  if (days.has(today) || days.has(yesterday)) {
    let cursor = days.has(today) ? today : yesterday;
    current = 1;
    while (days.has(prevDayKey(cursor))) {
      cursor = prevDayKey(cursor);
      current += 1;
    }
  }

  return {
    currentStreak: current,
    longestStreak: longest,
    lastQualifyingDay: qualifyingDays.at(-1) ?? null,
    qualifyingDays,
  };
}
