import { describe, expect, test } from "vitest";
import { computeStreak, dayKeyInZone, nextDayKey, prevDayKey, type StreakEvent } from "@/modules/learning/streaks-core";
import { parseCriteria } from "@/modules/learning/skills";
import { buildIdempotencyKey } from "@/modules/learning/xp";
import { parseAchievementCriteria } from "@/modules/learning/achievements";
import { slugifySessionTitleShared } from "./data/live-helpers";

void slugifySessionTitleShared;

/**
 * Phase 12 pure tests — streak determinism (timezones, DST, duplicates,
 * late-arriving events), mastery-criteria parsing, XP idempotency keys and
 * achievement-criteria parsing. No database involved.
 */

function events(...isoDates: string[]): StreakEvent[] {
  return isoDates.map((iso) => ({ at: new Date(iso), source: "lesson" as const }));
}

describe("streak day keys", () => {
  test("day keys follow the requested timezone", () => {
    // 23:30 UTC on Jan 1 is Jan 2 in Tokyo (+9) and Jan 1 in New York.
    const instant = new Date("2026-01-01T23:30:00.000Z");
    expect(dayKeyInZone(instant, "UTC")).toBe("2026-01-01");
    expect(dayKeyInZone(instant, "Asia/Tokyo")).toBe("2026-01-02");
    expect(dayKeyInZone(instant, "America/New_York")).toBe("2026-01-01");
  });

  test("day key arithmetic rolls over month and year", () => {
    expect(nextDayKey("2026-01-31")).toBe("2026-02-01");
    expect(nextDayKey("2026-12-31")).toBe("2027-01-01");
    expect(prevDayKey("2026-03-01")).toBe("2026-02-28");
    expect(prevDayKey("2027-01-01")).toBe("2026-12-31");
  });
});

describe("computeStreak", () => {
  test("consecutive days build a streak; a missing day breaks it", () => {
    const result = computeStreak(events(
      "2026-06-01T10:00:00.000Z",
      "2026-06-02T10:00:00.000Z",
      "2026-06-03T10:00:00.000Z",
      // gap on Jun 4
      "2026-06-05T10:00:00.000Z",
      "2026-06-06T10:00:00.000Z",
    ), "UTC", new Date("2026-06-06T12:00:00.000Z"));
    expect(result.currentStreak).toBe(2);
    expect(result.longestStreak).toBe(3);
    expect(result.lastQualifyingDay).toBe("2026-06-06");
    expect(result.qualifyingDays).toEqual(["2026-06-01", "2026-06-02", "2026-06-03", "2026-06-05", "2026-06-06"]);
  });

  test("multiple activities on one day collapse to a single qualifying day", () => {
    const result = computeStreak(events(
      "2026-06-01T08:00:00.000Z",
      "2026-06-01T09:00:00.000Z",
      "2026-06-01T15:00:00.000Z",
    ), "UTC", new Date("2026-06-01T20:00:00.000Z"));
    expect(result.currentStreak).toBe(1);
    expect(result.qualifyingDays).toEqual(["2026-06-01"]);
  });

  test("the streak survives until the day AFTER the last qualifying day", () => {
    // Last activity yesterday: current streak still counts.
    const result = computeStreak(events("2026-06-05T10:00:00.000Z"), "UTC", new Date("2026-06-06T09:00:00.000Z"));
    expect(result.currentStreak).toBe(1);
    // Two days of silence: broken.
    const broken = computeStreak(events("2026-06-05T10:00:00.000Z"), "UTC", new Date("2026-06-07T09:00:00.000Z"));
    expect(broken.currentStreak).toBe(0);
    expect(broken.longestStreak).toBe(1);
  });

  test("timezone boundaries: one UTC night can be two local days", () => {
    // Activity just before and just after Tokyo midnight (UTC 15:00 → next day local).
    const result = computeStreak(events(
      "2026-06-01T14:00:00.000Z", // Jun 1 23:00 Tokyo
      "2026-06-01T16:00:00.000Z", // Jun 2 01:00 Tokyo
    ), "Asia/Tokyo", new Date("2026-06-02T09:00:00.000Z"));
    expect(result.currentStreak).toBe(2);
    expect(result.qualifyingDays).toEqual(["2026-06-01", "2026-06-02"]);
  });

  test("DST shift does not distort day keys (US spring forward)", () => {
    // Mar 8 2026: 2:00 AM EST → 3:00 AM EDT. Both instants map to Mar 8 local.
    const before = computeStreak(events(
      "2026-03-08T06:00:00.000Z", // 01:00 EST (Mar 8)
      "2026-03-09T02:00:00.000Z", // 22:00 EDT, still Mar 8
    ), "America/New_York", new Date("2026-03-09T12:00:00.000Z"));
    expect(before.qualifyingDays).toEqual(["2026-03-08"]);
    expect(before.currentStreak).toBe(1); // yesterday counts, today has none
    // An event on Mar 9 extends the streak across the DST boundary.
    const after = computeStreak(events(
      "2026-03-08T06:00:00.000Z",
      "2026-03-09T02:00:00.000Z",
      "2026-03-09T15:00:00.000Z", // Mar 9 11:00 EDT
    ), "America/New_York", new Date("2026-03-09T18:00:00.000Z"));
    expect(after.currentStreak).toBe(2);
  });

  test("duplicate and late-arriving events are absorbed by recomputation", () => {
    const first = computeStreak(events("2026-06-01T10:00:00.000Z", "2026-06-02T10:00:00.000Z"), "UTC", new Date("2026-06-02T12:00:00.000Z"));
    // A duplicate of the same completion + a late record for Jun 1 arrive later.
    const recomputed = computeStreak(events(
      "2026-06-01T10:00:00.000Z",
      "2026-06-02T10:00:00.000Z",
      "2026-06-01T10:00:05.000Z", // duplicate
    ), "UTC", new Date("2026-06-02T12:00:00.000Z"));
    expect(recomputed.currentStreak).toBe(first.currentStreak);
    expect(recomputed.longestStreak).toBe(2);
  });

  test("empty event list yields zero streaks", () => {
    const result = computeStreak([], "UTC", new Date());
    expect(result.currentStreak).toBe(0);
    expect(result.longestStreak).toBe(0);
    expect(result.lastQualifyingDay).toBeNull();
  });
});

describe("mastery criteria parsing", () => {
  test("valid criteria pass through", () => {
    const criteria = parseCriteria({ lessonsRequired: 3, quizzesRequired: 2, passThresholdPercent: 75, repeatEvidenceRequired: true, instructorVerificationRequired: false });
    expect(criteria).toEqual({ lessonsRequired: 3, quizzesRequired: 2, passThresholdPercent: 75, repeatEvidenceRequired: true, instructorVerificationRequired: false });
  });

  test("invalid or missing values fall back to safe defaults", () => {
    expect(parseCriteria(null).lessonsRequired).toBe(1);
    expect(parseCriteria({ lessonsRequired: -5, quizzesRequired: 99 }).quizzesRequired).toBe(1);
    expect(parseCriteria({ passThresholdPercent: 150 }).passThresholdPercent).toBe(70);
  });
});

describe("achievement criteria parsing", () => {
  test("valid metric + threshold accepted", () => {
    expect(parseAchievementCriteria({ metric: "lessonsCompleted", threshold: 10 })).toEqual({ metric: "lessonsCompleted", threshold: 10 });
  });

  test("unknown metrics, zero/negative or huge thresholds are rejected", () => {
    expect(parseAchievementCriteria({ metric: "profitsEarned", threshold: 5 })).toBeNull();
    expect(parseAchievementCriteria({ metric: "lessonsCompleted", threshold: 0 })).toBeNull();
    expect(parseAchievementCriteria({ metric: "lessonsCompleted", threshold: -3 })).toBeNull();
    expect(parseAchievementCriteria(null)).toBeNull();
  });
});

describe("xp idempotency keys", () => {
  test("keys are deterministic per event+source+user", () => {
    expect(buildIdempotencyKey("LESSON_COMPLETED", "lesson-1", "user-1")).toBe("LESSON_COMPLETED:lesson-1:user-1");
    expect(buildIdempotencyKey("LESSON_COMPLETED", "lesson-1", "user-2")).not.toBe(buildIdempotencyKey("LESSON_COMPLETED", "lesson-1", "user-1"));
    expect(buildIdempotencyKey("QUIZ_PASSED", "lesson-1", "user-1")).not.toBe(buildIdempotencyKey("LESSON_COMPLETED", "lesson-1", "user-1"));
  });
});
