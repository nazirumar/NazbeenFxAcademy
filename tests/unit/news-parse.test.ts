import { describe, expect, it } from "vitest";
import {
  buildExternalKey,
  isStale,
  normalizeCurrency,
  normalizeImpact,
  parseForexFactoryRows,
  parseMyfxbookRows,
  sanitizeText,
  sanitizeValue,
  zonedTimeToUtc,
  type RawCalendarRow,
} from "@/modules/news/parse";

const NOW = new Date("2026-12-06T12:00:00Z");

describe("news sanitisation", () => {
  it("strips markup characters and collapses whitespace", () => {
    expect(sanitizeText("  <b>CPI</b>   m/m\n ")).toBe("bCPI/b m/m");
    expect(sanitizeText("<script>alert(1)</script>")).toBe("scriptalert(1)/script");
  });

  it("keeps display string values but maps placeholders to null", () => {
    expect(sanitizeValue("0.2%")).toBe("0.2%");
    expect(sanitizeValue("92K")).toBe("92K");
    expect(sanitizeValue("-")).toBeNull();
    expect(sanitizeValue("—")).toBeNull();
    expect(sanitizeValue("N/A")).toBeNull();
    expect(sanitizeValue("")).toBeNull();
  });

  it("normalises impact labels and ignores unknowns", () => {
    expect(normalizeImpact("High Impact")).toBe("HIGH");
    expect(normalizeImpact("impact-red")).toBe("HIGH");
    expect(normalizeImpact("Medium")).toBe("MEDIUM");
    expect(normalizeImpact("Low")).toBe("LOW");
    expect(normalizeImpact("")).toBe("UNKNOWN");
  });

  it("normalises currency codes", () => {
    expect(normalizeCurrency(" usd ")).toBe("USD");
    expect(normalizeCurrency("EUR/USD")).toBe("EUR"); // first three letters only
    expect(normalizeCurrency("$")).toBe("");
  });
});

describe("zonedTimeToUtc", () => {
  it("resolves summer and winter offsets for a DST zone", () => {
    const summer = zonedTimeToUtc(
      { year: 2026, month: 6, day: 9, hour: 12, minute: 0 },
      "Europe/London",
    );
    const winter = zonedTimeToUtc(
      { year: 2026, month: 11, day: 9, hour: 12, minute: 0 },
      "Europe/London",
    );
    expect(summer.toISOString()).toBe("2026-07-09T11:00:00.000Z");
    expect(winter.toISOString()).toBe("2026-12-09T12:00:00.000Z");
  });

  it("treats UTC as an identity mapping", () => {
    const utc = zonedTimeToUtc({ year: 2026, month: 11, day: 9, hour: 19, minute: 0 }, "Etc/UTC");
    expect(utc.toISOString()).toBe("2026-12-09T19:00:00.000Z");
  });
});

describe("MyFXBook parsing", () => {
  it("prefers the absolute epoch and keeps only high-impact EUR/USD", () => {
    const rows: RawCalendarRow[] = [
      {
        epochMs: Date.UTC(2026, 11, 9, 19, 0),
        currency: "USD",
        title: "Federal Funds Rate",
        impact: "high",
        forecast: "4.25%",
      },
      {
        epochMs: Date.UTC(2026, 11, 9, 19, 0),
        currency: "USD",
        title: "Low-impact noise",
        impact: "low",
      },
      {
        epochMs: Date.UTC(2026, 11, 10, 7, 0),
        currency: "GBP",
        title: "BoE Chatter",
        impact: "high",
      },
    ];
    const events = parseMyfxbookRows(rows, { timeZone: "Etc/UTC", now: NOW });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      source: "MYFXBOOK",
      currency: "USD",
      title: "Federal Funds Rate",
      eventAt: "2026-12-09T19:00:00.000Z",
      sourceTimezone: "UTC",
      impact: "HIGH",
    });
  });

  it("falls back to the printed wall clock using the source zone", () => {
    const rows: RawCalendarRow[] = [
      { dateLabel: "Wednesday, Dec 09, 2026", dateTime: "Dec 09, 14:00", currency: "EUR", title: "ECB Press Conference", impact: "high" },
    ];
    const events = parseMyfxbookRows(rows, { timeZone: "Europe/Berlin", now: NOW });
    expect(events).toHaveLength(1);
    // 14:00 Berlin in December is 13:00 UTC (CET, +1).
    expect(events[0]?.eventAt).toBe("2026-12-09T13:00:00.000Z");
  });
});

describe("ForexFactory parsing", () => {
  it("maps am/pm wall times in UTC directly", () => {
    const rows: RawCalendarRow[] = [
      { dateLabel: "Mon Dec 7", time: "8:30am", currency: "EUR", title: "ECB Speaker", impact: "high" },
      { dateLabel: "Wed Dec 9", time: "2:00pm", currency: "USD", title: "FOMC Statement", impact: "high" },
    ];
    const events = parseForexFactoryRows(rows, { timeZone: "Etc/UTC", now: NOW });
    expect(events.map((event) => event.eventAt)).toEqual([
      "2026-12-07T08:30:00.000Z",
      "2026-12-09T14:00:00.000Z",
    ]);
  });

  it("drops rows missing a time or date", () => {
    const rows: RawCalendarRow[] = [
      { dateLabel: "Mon Dec 7", time: "", currency: "USD", title: "No time", impact: "high" },
      { dateLabel: "", time: "9:00am", currency: "USD", title: "No date", impact: "high" },
    ];
    expect(parseForexFactoryRows(rows, { timeZone: "Etc/UTC", now: NOW })).toHaveLength(0);
  });
});

describe("dedupe and keys", () => {
  it("builds deterministic, source-specific keys", () => {
    const a = buildExternalKey("MYFXBOOK", "USD", "CPI m/m", "2026-12-10T13:30:00.000Z");
    const b = buildExternalKey("MYFXBOOK", "USD", "CPI m/m", "2026-12-10T13:30:00.000Z");
    const c = buildExternalKey("FOREXFACTORY", "USD", "CPI m/m", "2026-12-10T13:30:00.000Z");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it("prefers a duplicate row that carries an actual print", () => {
    const base = {
      dateLabel: "Thu Dec 10",
      time: "8:30am",
      currency: "USD" as const,
      title: "CPI m/m",
      impact: "high",
    };
    const rows: RawCalendarRow[] = [
      { ...base, forecast: "0.2%" },
      { ...base, forecast: "0.2%", actual: "0.1%" },
    ];
    const events = parseForexFactoryRows(rows, { timeZone: "Etc/UTC", now: NOW });
    expect(events).toHaveLength(1);
    expect(events[0]?.actual).toBe("0.1%");
  });
});

describe("isStale", () => {
  it("treats missing or old observations as stale", () => {
    expect(isStale(null)).toBe(true);
    expect(isStale(new Date(Date.now() - 25 * 60 * 60_000))).toBe(true);
    expect(isStale(new Date(Date.now() - 60_000))).toBe(false);
  });
});
