import { describe, expect, it } from "vitest";
import { goalCreateSchema, goalUpdateSchema } from "@/modules/auth/schemas";
import { preferencesSchema } from "@/modules/auth/schemas";
import { statusForError } from "@/types/api";

describe("goalCreateSchema", () => {
  it("accepts a valid education-focused goal", () => {
    const result = goalCreateSchema.safeParse({
      title: "Study 30 minutes per day",
      description: "Consistency over intensity.",
      targetMinutesPerDay: 30,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.targetMinutesPerDay).toBe(30);
    }
  });

  it("rejects titles that are too short", () => {
    const result = goalCreateSchema.safeParse({ title: "ab" });
    expect(result.success).toBe(false);
  });

  it("rejects daily targets outside 5–480 minutes", () => {
    expect(goalCreateSchema.safeParse({ title: "Valid goal title", targetMinutesPerDay: 4 }).success).toBe(false);
    expect(goalCreateSchema.safeParse({ title: "Valid goal title", targetMinutesPerDay: 481 }).success).toBe(false);
    expect(goalCreateSchema.safeParse({ title: "Valid goal title", targetMinutesPerDay: 480 }).success).toBe(true);
  });

  it("coerces an ISO target date", () => {
    const result = goalCreateSchema.safeParse({ title: "Finish Forex Foundations", targetDate: "2026-12-31" });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.targetDate).toBeInstanceOf(Date);
    }
  });
});

describe("goalUpdateSchema", () => {
  it("accepts status transitions only from the enum", () => {
    expect(goalUpdateSchema.safeParse({ status: "COMPLETED" }).success).toBe(true);
    expect(goalUpdateSchema.safeParse({ status: "ACTIVE" }).success).toBe(true);
    expect(goalUpdateSchema.safeParse({ status: "ARCHIVED" }).success).toBe(true);
    expect(goalUpdateSchema.safeParse({ status: "DELETED" }).success).toBe(false);
  });
});

describe("preferencesSchema", () => {
  it("accepts the full preferences payload", () => {
    const result = preferencesSchema.safeParse({
      theme: "dark",
      timezone: "Europe/Berlin",
      preferredLanguage: "en",
      dailyStudyGoalMinutes: 45,
      notifyLearningReminders: true,
      notifyAnnouncements: false,
      notifyCourseUpdates: true,
      notifyEmail: false,
    });
    expect(result.success).toBe(true);
  });

  it("rejects unknown themes, junk timezones and out-of-range goals", () => {
    const base = {
      theme: "dark",
      timezone: "Europe/Berlin",
      preferredLanguage: "en",
      dailyStudyGoalMinutes: 30,
      notifyLearningReminders: true,
      notifyAnnouncements: true,
      notifyCourseUpdates: true,
      notifyEmail: false,
    };
    expect(preferencesSchema.safeParse({ ...base, theme: "neon" }).success).toBe(false);
    expect(preferencesSchema.safeParse({ ...base, timezone: "Mars/Olympus" }).success).toBe(false);
    expect(preferencesSchema.safeParse({ ...base, dailyStudyGoalMinutes: 2 }).success).toBe(false);
  });
});

describe("statusForError", () => {
  it("maps error codes to HTTP statuses", () => {
    expect(statusForError("BAD_REQUEST")).toBe(400);
    expect(statusForError("UNAUTHORIZED")).toBe(401);
    expect(statusForError("FORBIDDEN")).toBe(403);
    expect(statusForError("NOT_FOUND")).toBe(404);
    expect(statusForError("CONFLICT")).toBe(409);
    expect(statusForError("VALIDATION")).toBe(400);
    expect(statusForError("RATE_LIMITED")).toBe(429);
    expect(statusForError("INTERNAL")).toBe(500);
  });
});
