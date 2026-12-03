import { describe, expect, test } from "vitest";
import {
  canTransition, checkinWindow, deriveSessionState, reminderSchedule, CHECKIN_GRACE_MINUTES,
} from "@/modules/live/lifecycle";
import { buildSessionIcs, dateKeyInZone, formatInZone, isValidTimezone } from "@/modules/live/time";
import { generateCheckinCode, hashCheckinCode } from "@/modules/live/checkin";
import { validateMeetingUrl } from "@/modules/live/providers";
import { ALLOWED_RESOURCE_TYPES, buildResourceKey, isConfiguredResourceMime, matchesMagicBytesHelper } from "./data/live-helpers";
import { slugifySessionTitleShared } from "./data/live-helpers";

/**
 * Phase 11 unit tests — pure lifecycle, time/ICS, check-in, provider and
 * upload-validation logic. No database involved.
 */

const T0 = new Date("2026-06-15T10:00:00.000Z");

function session(overrides: Partial<Parameters<typeof deriveSessionState>[0]> = {}) {
  return {
    status: "PUBLISHED" as const,
    startsAt: new Date("2026-06-15T12:00:00.000Z"),
    endsAt: new Date("2026-06-15T13:00:00.000Z"),
    joinWindowMinutes: 15,
    ...overrides,
  };
}

describe("lifecycle transitions", () => {
  test("valid transitions are allowed", () => {
    expect(canTransition("DRAFT", "PUBLISHED")).toBe(true);
    expect(canTransition("DRAFT", "SCHEDULED")).toBe(true);
    expect(canTransition("PUBLISHED", "LIVE")).toBe(true);
    expect(canTransition("PUBLISHED", "CANCELLED")).toBe(true);
    expect(canTransition("SCHEDULED", "POSTPONED")).toBe(true);
    expect(canTransition("LIVE", "COMPLETED")).toBe(true);
    expect(canTransition("CANCELLED", "PUBLISHED")).toBe(true);
    expect(canTransition("POSTPONED", "SCHEDULED")).toBe(true);
  });

  test("invalid transitions are rejected", () => {
    expect(canTransition("DRAFT", "LIVE")).toBe(false);
    expect(canTransition("COMPLETED", "LIVE")).toBe(false);
    expect(canTransition("COMPLETED", "PUBLISHED")).toBe(false);
    expect(canTransition("CANCELLED", "COMPLETED")).toBe(false);
    expect(canTransition("LIVE", "DRAFT")).toBe(false);
    // Unpublish is allowed only from PUBLISHED/SCHEDULED (spec section 7), never LIVE.
    expect(canTransition("PUBLISHED", "DRAFT")).toBe(true);
    expect(canTransition("SCHEDULED", "DRAFT")).toBe(true);
  });
});

describe("deriveSessionState", () => {
  test("published before start stays PUBLISHED and open for registration", () => {
    const state = deriveSessionState(session(), T0);
    expect(state.effective).toBe("PUBLISHED");
    expect(state.registrationOpen).toBe(true);
    expect(state.joinable).toBe(false);
    expect(state.finished).toBe(false);
  });

  test("within join window becomes LIVE and joinable", () => {
    const inWindow = new Date("2026-06-15T11:50:00.000Z"); // 10 min before start
    const state = deriveSessionState(session(), inWindow);
    expect(state.effective).toBe("LIVE");
    expect(state.joinable).toBe(true);
    expect(state.registrationOpen).toBe(true); // still before start
  });

  test("after end becomes COMPLETED, not joinable, registration closed", () => {
    const after = new Date("2026-06-15T13:01:00.000Z");
    const state = deriveSessionState(session(), after);
    expect(state.effective).toBe("COMPLETED");
    expect(state.joinable).toBe(false);
    expect(state.registrationOpen).toBe(false);
    expect(state.finished).toBe(true);
  });

  test("CANCELLED stays CANCELLED regardless of window", () => {
    const state = deriveSessionState(session({ status: "CANCELLED" }), new Date("2026-06-15T11:50:00.000Z"));
    expect(state.effective).toBe("CANCELLED");
    expect(state.joinable).toBe(false);
    expect(state.registrationOpen).toBe(false);
  });

  test("joinWindowMinutes controls the join open time", () => {
    const thirtyBefore = new Date("2026-06-15T11:30:00.000Z");
    expect(deriveSessionState(session({ joinWindowMinutes: 45 }), thirtyBefore).joinable).toBe(true);
    expect(deriveSessionState(session({ joinWindowMinutes: 15 }), thirtyBefore).joinable).toBe(false);
  });
});

describe("check-in window", () => {
  test("open during join window, closed before and after grace", () => {
    const s = session();
    expect(checkinWindow(s, new Date("2026-06-15T11:50:00.000Z"))).toBe(true);
    expect(checkinWindow(s, new Date("2026-06-15T10:00:00.000Z"))).toBe(false); // before window
    const graceEnd = new Date("2026-06-15T13:00:00.000Z");
    graceEnd.setMinutes(graceEnd.getMinutes() + CHECKIN_GRACE_MINUTES);
    expect(checkinWindow(s, new Date("2026-06-15T13:05:00.000Z"))).toBe(true); // inside grace
    expect(checkinWindow(s, new Date(graceEnd.getTime() + 60_000))).toBe(false);
  });

  test("explicitly completed or cancelled sessions never accept check-ins", () => {
    expect(checkinWindow(session({ status: "COMPLETED" }), new Date("2026-06-15T12:30:00.000Z"))).toBe(false);
    expect(checkinWindow(session({ status: "CANCELLED" }), new Date("2026-06-15T12:30:00.000Z"))).toBe(false);
  });
});

describe("reminder schedule", () => {
  test("future reminders computed, past offsets excluded", () => {
    const start = new Date("2026-06-17T12:00:00.000Z"); // > 24h after T0
    const schedule = reminderSchedule(start, T0);
    const kinds = schedule.map((item) => item.kind);
    expect(kinds).toEqual(["REMINDER_24H", "REMINDER_1H", "REMINDER_15M"]);
    expect(schedule[0]!.scheduledFor.toISOString()).toBe("2026-06-16T12:00:00.000Z");
    expect(schedule[2]!.scheduledFor.toISOString()).toBe("2026-06-17T11:45:00.000Z");
  });

  test("late registrations drop already-past offsets", () => {
    // Start 2h02m out: 24h offset is in the past, 1h and 15m are not.
    const schedule = reminderSchedule(new Date(T0.getTime() + 2 * 60 * 60_000 + 2 * 60_000), T0);
    expect(schedule.map((item) => item.kind)).toEqual(["REMINDER_1H", "REMINDER_15M"]);
    // Started 5 minutes out: every offset is already past — no reminder jobs.
    const tiny = reminderSchedule(new Date(T0.getTime() + 5 * 60_000), T0);
    expect(tiny).toEqual([]);
  });
});

describe("ICS generation", () => {
  test("produces RFC 5545 essentials with UTC stamps and no meeting URL", () => {
    const ics = buildSessionIcs({
      uid: "session-1",
      title: "Intro; Webinar, Part 1",
      description: "Line1\nLine2",
      startsAt: new Date("2026-06-15T12:00:00.000Z"),
      endsAt: new Date("2026-06-15T13:00:00.000Z"),
      providerName: "Zoom",
      detailsUrl: "https://academy.example/dashboard/live/intro",
      status: "CONFIRMED",
    });
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("DTSTART:20260615T120000Z");
    expect(ics).toContain("DTEND:20260615T130000Z");
    expect(ics).toContain("SUMMARY:Intro\\; Webinar\\, Part 1");
    expect(ics).toContain("DESCRIPTION:Line1\\nLine2");
    expect(ics).toContain("STATUS:CONFIRMED");
    expect(ics).not.toContain("zoom.us/j/");
    expect(ics.trimEnd().endsWith("END:VCALENDAR")).toBe(true);
    // Long lines are folded with CRLF + space.
    for (const line of ics.split("\r\n")) {
      expect(line.length).toBeLessThanOrEqual(75);
    }
  });

  test("cancelled sessions export with STATUS:CANCELLED", () => {
    const ics = buildSessionIcs({
      uid: "s2", title: "X", description: "", startsAt: new Date(), endsAt: new Date(),
      providerName: null, detailsUrl: "https://a.b/c", status: "CANCELLED",
    });
    expect(ics).toContain("STATUS:CANCELLED");
  });
});

describe("timezone + slug helpers", () => {
  test("validates IANA zones and rejects junk", () => {
    expect(isValidTimezone("Africa/Lagos")).toBe(true);
    expect(isValidTimezone("Not/AZone")).toBe(false);
    expect(isValidTimezone("../../etc/passwd")).toBe(false);
  });

  test("formats in a zone and buckets by date key", () => {
    expect(formatInZone(new Date("2026-06-15T12:00:00.000Z"), "UTC")).toMatch(/Jun 15, 2026/);
    expect(dateKeyInZone(new Date("2026-06-15T12:00:00.000Z"), "UTC")).toBe("2026-06-15");
    expect(dateKeyInZone(new Date("2026-06-15T01:00:00.000Z"), "Asia/Tokyo")).toBe("2026-06-15");
  });

  test("slug base is URL-safe and bounded", () => {
    expect(slugifySessionTitleShared("Live Forex Class: June!")).toBe("live-forex-class-june");
    expect(slugifySessionTitleShared("!!!")).toBe("session");
  });
});

describe("check-in codes", () => {
  test("six digits, deterministic hash, distinct codes hash differently", () => {
    const code = generateCheckinCode();
    expect(code).toMatch(/^\d{6}$/);
    expect(hashCheckinCode(code)).toBe(hashCheckinCode(` ${code} `)); // trimmed
    expect(hashCheckinCode(code)).not.toBe(hashCheckinCode("000001"));
    expect(hashCheckinCode(code)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("meeting URL validation", () => {
  const provider = { allowedDomains: ["zoom.us", "meet.google.com"], kind: "EXTERNAL_LINK" as const };

  test("https links on allowlisted domains pass", () => {
    expect(validateMeetingUrl("https://zoom.us/j/123", provider)).toBeNull();
    expect(validateMeetingUrl("https://us05web.zoom.us/j/123", provider)).toBeNull();
    expect(validateMeetingUrl("https://meet.google.com/abc-def", provider)).toBeNull();
  });

  test("http and off-domain links are rejected", () => {
    expect(validateMeetingUrl("http://zoom.us/j/123", provider)).toMatch(/https/);
    expect(validateMeetingUrl("https://evil.example/j/123", provider)).toMatch(/approved|allowlist/i);
    expect(validateMeetingUrl("javascript:alert(1)", provider)).toMatch(/https/);
    expect(validateMeetingUrl("https://zoom.us.evil.example/j/1", provider)).toMatch(/approved|allowlist/i);
  });

  test("no allowlist accepts any https link", () => {
    expect(validateMeetingUrl("https://anywhere.example/meet", { allowedDomains: [], kind: "EXTERNAL_LINK" })).toBeNull();
  });
});

describe("upload validation helpers", () => {
  test("allowlisted MIME types only", () => {
    expect(isConfiguredResourceMime("application/pdf")).toBe(true);
    expect(isConfiguredResourceMime("application/x-msdownload")).toBe(false);
    expect(Object.keys(ALLOWED_RESOURCE_TYPES).every((mime) => mime.startsWith("image/") || ["application/pdf", "text/plain"].includes(mime))).toBe(true);
  });

  test("magic bytes must match the declared type", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    const exe = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]);
    expect(matchesMagicBytesHelper("image/png", png)).toBe(true);
    expect(matchesMagicBytesHelper("application/pdf", pdf)).toBe(true);
    expect(matchesMagicBytesHelper("image/png", pdf)).toBe(false);
    expect(matchesMagicBytesHelper("image/png", exe)).toBe(false);
  });

  test("storage keys are UUID+ext with no user input", () => {
    const key = buildResourceKey("application/pdf");
    expect(key).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(key).not.toMatch(/\/|\.\./);
  });
});
