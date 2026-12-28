import { describe, expect, it } from "vitest";
import { parseAnalyticsRange } from "@/modules/admin/analytics/filters";

describe("analytics date range parsing", () => {
  it("defaults to 30d and builds a previous window of equal length", () => {
    const { range, normalized } = parseAnalyticsRange({ now: new Date("2026-06-15T12:00:00Z") });
    expect(normalized.range).toBe("30d");
    expect(range.from.toISOString().slice(0, 10)).toBe("2026-05-17");
    expect(range.to.toISOString().slice(0, 10)).toBe("2026-06-15");
    expect(range.previousFrom.toISOString().slice(0, 10)).toBe("2026-04-17");
    expect(range.previousTo.toISOString().slice(0, 10)).toBe("2026-05-16");
  });

  it("supports today", () => {
    const { range } = parseAnalyticsRange({ range: "today", now: new Date("2026-06-15T12:00:00Z") });
    expect(range.from.toISOString()).toBe("2026-06-15T00:00:00.000Z");
    expect(range.to.toISOString()).toBe("2026-06-15T23:59:59.999Z");
  });

  it("supports this year", () => {
    const { range } = parseAnalyticsRange({ range: "year", now: new Date("2026-06-15T12:00:00Z") });
    expect(range.from.toISOString().slice(0, 10)).toBe("2026-01-01");
    expect(range.to.toISOString().slice(0, 10)).toBe("2026-06-15");
  });

  it("accepts a valid custom range and clamps to 366 days", () => {
    const { range, normalized } = parseAnalyticsRange({ range: "custom", from: "2025-01-01", to: "2026-12-31", now: new Date("2026-06-15T12:00:00Z") });
    expect(normalized.range).toBe("custom");
    expect(range.from.toISOString().slice(0, 10)).toBe("2025-01-01");
    expect(range.to.toISOString().slice(0, 10)).toBe("2026-01-01"); // clamped to 366-day window from start
  });

  it("falls back safely on invalid custom input and flags it", () => {
    const { range, normalized, invalidCustomRange } = parseAnalyticsRange({ range: "custom", from: "bad", to: "also-bad", now: new Date("2026-06-15T12:00:00Z") });
    expect(normalized.range).toBe("30d");
    expect(range.label).toBe("Last 30 days");
    expect(invalidCustomRange).toBe(true);
  });

  it("accepts real calendar dates only", () => {
    expect(parseAnalyticsRange({ range: "custom", from: "2026-02-30", to: "2026-03-01" }).invalidCustomRange).toBe(true);
    expect(parseAnalyticsRange({ range: "custom", from: "2026-02-28", to: "2026-03-01" }).invalidCustomRange).toBe(false);
  });
});
