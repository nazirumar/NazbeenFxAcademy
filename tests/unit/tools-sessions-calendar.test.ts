import { describe, expect, it, vi, afterEach } from "vitest";
import {
  FOREX_SESSIONS,
  SESSION_DISCLAIMER,
  formatCountdown,
  getAllSessionStatuses,
  getSessionOverlaps,
  getSessionStatus,
  getWallClock,
} from "@/modules/tools/forex-sessions";
import { FinnhubCalendarProvider, filterEvents, isValidDateString, type NormalizedCalendarEvent } from "@/modules/tools/economic-calendar";

const session = (id: "sydney" | "tokyo" | "london" | "new-york") =>
  FOREX_SESSIONS.find((item) => item.id === id)!;

describe("wall clock (Intl-derived offsets — nothing hardcoded)", () => {
  it("reports London at UTC+0 in January and UTC+1 in July (BST)", () => {
    expect(getWallClock("Europe/London", new Date("2026-01-15T12:00:00Z")).offsetMinutes).toBe(0);
    expect(getWallClock("Europe/London", new Date("2026-07-15T12:00:00Z")).offsetMinutes).toBe(60);
  });

  it("reports New York at UTC−5 in winter and UTC−4 in summer (EDT)", () => {
    expect(getWallClock("America/New_York", new Date("2026-01-15T17:00:00Z")).offsetMinutes).toBe(-300);
    expect(getWallClock("America/New_York", new Date("2026-07-15T17:00:00Z")).offsetMinutes).toBe(-240);
  });

  it("reports Sydney at UTC+11 (AEDT) in January and UTC+10 (AEST) in July", () => {
    expect(getWallClock("Australia/Sydney", new Date("2026-01-15T00:00:00Z")).offsetMinutes).toBe(660);
    expect(getWallClock("Australia/Sydney", new Date("2026-07-15T00:00:00Z")).offsetMinutes).toBe(600);
  });

  it("Tokyo has no daylight saving — the offset is constant", () => {
    expect(getWallClock("Asia/Tokyo", new Date("2026-01-15T00:00:00Z")).offsetMinutes).toBe(540);
    expect(getWallClock("Asia/Tokyo", new Date("2026-07-15T00:00:00Z")).offsetMinutes).toBe(540);
  });
});

describe("session status across DST transitions", () => {
  it("London on a mid-January weekday: open 08:00–17:00 local = 08:00–17:00 UTC", () => {
    // Wednesday 2026-01-14, 10:00 UTC — inside the session.
    const status = getSessionStatus(session("london"), new Date("2026-01-14T10:00:00Z"));
    expect(status.isOpen).toBe(true);
    expect(status.opensAt).toBe("2026-01-14T08:00:00.000Z");
    expect(status.closesAt).toBe("2026-01-14T17:00:00.000Z");
    expect(status.utcOffsetLabel).toBe("UTC+00:00");
  });

  it("London on a mid-July weekday: 08:00 BST opens at 07:00 UTC (DST handled)", () => {
    // Wednesday 2026-07-15, 09:00 UTC — session opened 07:00 UTC (08:00 BST).
    const status = getSessionStatus(session("london"), new Date("2026-07-15T09:00:00Z"));
    expect(status.isOpen).toBe(true);
    expect(status.opensAt).toBe("2026-07-15T07:00:00.000Z");
    expect(status.closesAt).toBe("2026-07-15T16:00:00.000Z");
    expect(status.utcOffsetLabel).toBe("UTC+01:00");
  });

  it("New York in November after the DST fallback (2026-11-01): 08:00 EST = 13:00 UTC", () => {
    // Tuesday 2026-11-03, 14:00 UTC — session opened 13:00 UTC (08:00 EST).
    const status = getSessionStatus(session("new-york"), new Date("2026-11-03T14:00:00Z"));
    expect(status.isOpen).toBe(true);
    expect(status.opensAt).toBe("2026-11-03T13:00:00.000Z");
    expect(status.utcOffsetLabel).toBe("UTC-05:00");
  });

  it("New York in July (EDT): opens at 12:00 UTC", () => {
    const status = getSessionStatus(session("new-york"), new Date("2026-07-15T14:00:00Z"));
    expect(status.isOpen).toBe(true);
    expect(status.opensAt).toBe("2026-07-15T12:00:00.000Z");
    expect(status.utcOffsetLabel).toBe("UTC-04:00");
  });

  it("Sydney in April after the DST fallback (2026-04-05): opens 07:00 AEST = 21:00 UTC prev day", () => {
    // Tuesday 2026-04-07, 23:00 UTC — Wednesday local 09:00 AEST, session open since 21:00 UTC.
    const status = getSessionStatus(session("sydney"), new Date("2026-04-07T23:00:00Z"));
    expect(status.isOpen).toBe(true);
    expect(status.opensAt).toBe("2026-04-07T21:00:00.000Z");
    expect(status.utcOffsetLabel).toBe("UTC+10:00");
  });

  it("Sydney in January (AEDT): opens 20:00 UTC previous day", () => {
    const status = getSessionStatus(session("sydney"), new Date("2026-01-14T21:30:00Z"));
    expect(status.isOpen).toBe(true);
    // Local Thursday Jan 15 07:00 AEDT = Jan 14 20:00 UTC.
    expect(status.opensAt).toBe("2026-01-14T20:00:00.000Z");
    expect(status.utcOffsetLabel).toBe("UTC+11:00");
  });

  it("Tokyo opens 09:00 JST = 00:00 UTC with no DST shift all year", () => {
    const january = getSessionStatus(session("tokyo"), new Date("2026-01-14T02:00:00Z"));
    const july = getSessionStatus(session("tokyo"), new Date("2026-07-15T02:00:00Z"));
    expect(january.opensAt).toBe("2026-01-14T00:00:00.000Z");
    // Local Wednesday Jul 15 09:00 JST = Jul 15 00:00 UTC (same instant day).
    expect(july.opensAt).toBe("2026-07-15T00:00:00.000Z");
    expect(january.utcOffsetLabel).toBe("UTC+09:00");
    expect(july.utcOffsetLabel).toBe("UTC+09:00");
  });

  it("midnight crossing: Sydney's window runs across the local midnight boundary correctly", () => {
    // Sydney 07:00–16:00 local does NOT cross midnight — but the UTC window
    // for a January open (20:00 UTC day D) ends 05:00 UTC day D+1, crossing
    // the UTC midnight. Assert the close side.
    const status = getSessionStatus(session("sydney"), new Date("2026-01-14T21:00:00Z"));
    expect(status.isOpen).toBe(true);
    expect(status.closesAt).toBe("2026-01-14T05:00:00.000Z".replace("14T05", "15T05")); // 16:00 AEDT = 05:00 UTC next day
  });
});

describe("weekends and countdowns", () => {
  it("Friday evening UTC (after NY close) reports closed with next-open on Monday", () => {
    // Saturday 2026-01-17, 12:00 UTC — every session closed over the weekend.
    const statuses = getAllSessionStatuses(new Date("2026-01-17T12:00:00Z"));
    for (const status of statuses) {
      expect(status.isOpen).toBe(false);
      // The next window must land on a Mon–Fri DAY IN THE SESSION'S OWN TZ
      // (Sydney's Monday morning is Sunday evening UTC).
      const opensAt = new Date(status.opensAt);
      const localDow = getWallClock(status.timezone, opensAt).dayOfWeek;
      expect(localDow).toBeGreaterThanOrEqual(1);
      expect(localDow).toBeLessThanOrEqual(5);
      expect(status.opensAt > "2026-01-17T12:00:00Z").toBe(true);
    }
  });

  it("Sunday daytime: closed with a Monday-open countdown in minutes", () => {
    // Sunday 2026-01-18 00:00 UTC = Sunday 11:00 Sydney — next open is
    // Monday 07:00 local = Sunday 20:00 UTC.
    const status = getSessionStatus(session("sydney"), new Date("2026-01-18T00:00:00Z"));
    expect(status.isOpen).toBe(false);
    expect(status.opensAt).toBe("2026-01-18T20:00:00.000Z");
    expect(status.minutesUntilChange).toBe(1200);
    expect(Number.isFinite(status.minutesUntilChange)).toBe(true);
  });

  it("countdown to close equals the remaining minutes of the window", () => {
    // London closes 17:00 UTC on 2026-01-14; at 14:30 UTC → 150 minutes.
    const status = getSessionStatus(session("london"), new Date("2026-01-14T14:30:00Z"));
    expect(status.isOpen).toBe(true);
    expect(status.minutesUntilChange).toBe(150);
  });

  it("formatCountdown renders compact human labels", () => {
    expect(formatCountdown(150)).toBe("2h 30m");
    expect(formatCountdown(1490)).toBe("1d 0h 50m");
    expect(formatCountdown(1500)).toBe("1d 1h 00m");
    expect(formatCountdown(45)).toBe("45m");
  });
});

describe("session overlaps", () => {
  it("reports the London ∩ New York overlap in UTC with correct minutes", () => {
    // Mid-January: London 08:00–17:00 UTC, NY 13:00–22:00 UTC → 13:00–17:00 = 240 min.
    const overlaps = getSessionOverlaps(new Date("2026-01-14T10:00:00Z"));
    const londonNy = overlaps.find((o) => o.sessions.includes("London") && o.sessions.includes("New York"));
    expect(londonNy).toBeDefined();
    expect(londonNy!.minutes).toBe(240);
    expect(londonNy!.from).toBe("2026-01-14T13:00:00.000Z");
  });

  it("Tokyo ∩ Sydney overlap exists in their common window", () => {
    // Tokyo 00:00–09:00 UTC; Sydney (Jan) 20:00–05:00 UTC → 00:00–05:00 = 300 min.
    const overlaps = getSessionOverlaps(new Date("2026-01-14T02:00:00Z"));
    const sydneyTokyo = overlaps.find((o) => o.sessions.includes("Tokyo") && o.sessions.includes("Sydney"));
    expect(sydneyTokyo!.minutes).toBe(300);
  });

  it("pairs without a common window report zero minutes", () => {
    // Wednesday Jan 14 10:00 UTC: London is open 08:00–17:00 UTC; Sydney's
    // NEXT window runs Jan 14 20:00Z → Jan 15 05:00Z — no common minutes.
    const overlaps = getSessionOverlaps(new Date("2026-01-14T10:00:00Z"));
    const sydneyLondon = overlaps.find((o) => o.sessions.includes("London") && o.sessions.includes("Sydney"));
    expect(sydneyLondon!.minutes).toBe(0);
    expect(sydneyLondon!.from).toBeNull();
  });
});

describe("session honesty", () => {
  it("carries the holidays/broker-schedules disclaimer", () => {
    expect(SESSION_DISCLAIMER).toContain("public holidays");
    expect(SESSION_DISCLAIMER).toContain("broker schedules");
    expect(SESSION_DISCLAIMER.toLowerCase()).toContain("not a feed of live market status");
  });

  it("uses IANA identifiers for all four sessions", () => {
    for (const item of FOREX_SESSIONS) {
      expect(item.timezone).toMatch(/^[A-Za-z_]+\/[A-Za-z_]+$/);
    }
  });
});

// ---------------------------------------------------------------------------
// Economic calendar provider (mocked fetch — no live provider calls)
// ---------------------------------------------------------------------------

const sampleEvent = {
  country: "US",
  event: "Nonfarm Payrolls",
  impact: 3,
  datetime: "2026-12-04T13:30:00Z",
  estimateValue: 180000,
  prevValue: 150000,
  actualValue: 195000,
};

describe("economic calendar provider", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reports not-configured without a key and never calls the API", async () => {
    let called = 0;
    const provider = new FinnhubCalendarProvider(null);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      called += 1;
      throw new Error("should not be called");
    }) as typeof fetch;
    const result = await provider.fetchEvents({ from: "2026-12-01", to: "2026-12-07" });
    globalThis.fetch = originalFetch;
    expect(provider.isConfigured()).toBe(false);
    expect(result.ok).toBe(false);
    expect(result.error).toBe("not_configured");
    expect(called).toBe(0);
  });

  it("fetches, sanitizes and normalizes a documented response shape", async () => {
    const provider = new FinnhubCalendarProvider("finnhub-test-key");
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string) => {
      expect(String(url)).toContain("/calendar/economic?from=2026-12-01&to=2026-12-07");
      return new Response(
        JSON.stringify({ economicCalendar: [sampleEvent, { event: "<script>alert(1)</script>BAD", datetime: "bogus" }] }),
        { status: 200 },
      );
    }) as typeof fetch;
    const result = await provider.fetchEvents({ from: "2026-12-01", to: "2026-12-07" });
    globalThis.fetch = originalFetch;
    expect(result.ok).toBe(true);
    expect(result.stale).toBe(false);
    expect(result.events.length).toBe(1);
    expect(result.events[0]!.title).toBe("Nonfarm Payrolls");
    expect(result.events[0]!.impact).toBe("HIGH");
    expect(result.events[0]!.currency).toBe("USD");
    expect(result.events[0]!.forecast).toBe(180000);
    expect(result.events[0]!.previous).toBe(150000);
    expect(result.events[0]!.actual).toBe(195000);
    expect(result.events[0]!.id).toHaveLength(24);
  });

  it("maps impact 1/2/3 to LOW/MEDIUM/HIGH through the response", async () => {
    const provider = new FinnhubCalendarProvider("finnhub-test-key");
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          economicCalendar: [
            { ...sampleEvent, event: "A", impact: 1 },
            { ...sampleEvent, event: "B", impact: 2 },
            { ...sampleEvent, event: "C", impact: 3 },
            { ...sampleEvent, event: "D", impact: null },
          ],
        }),
        { status: 200 },
      )) as typeof fetch;
    const result = await provider.fetchEvents({ from: "2026-05-01", to: "2026-05-07" });
    globalThis.fetch = originalFetch;
    expect(result.ok).toBe(true);
    const impacts = result.events.map((event) => event.impact);
    expect(impacts).toEqual(["LOW", "MEDIUM", "HIGH", null]);
  });

  it("serves fresh cache without a second provider call", async () => {
    const provider = new FinnhubCalendarProvider("finnhub-test-key");
    let calls = 0;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response(JSON.stringify({ economicCalendar: [sampleEvent] }), { status: 200 });
    }) as typeof fetch;
    await provider.fetchEvents({ from: "2026-01-01", to: "2026-01-07" });
    await provider.fetchEvents({ from: "2026-01-01", to: "2026-01-07" });
    globalThis.fetch = originalFetch;
    expect(calls).toBe(1);
  });

  it("serves expired cache flagged stale when the provider fails", async () => {
    const provider = new FinnhubCalendarProvider("finnhub-test-key", 0);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response(JSON.stringify({ economicCalendar: [sampleEvent] }), { status: 200 })) as typeof fetch;
    await provider.fetchEvents({ from: "2026-02-01", to: "2026-02-07" });
    globalThis.fetch = (async () => {
      throw new Error("network down");
    }) as typeof fetch;
    const result = await provider.fetchEvents({ from: "2026-02-01", to: "2026-02-07" });
    globalThis.fetch = originalFetch;
    expect(result.ok).toBe(true);
    expect(result.stale).toBe(true);
    expect(result.events.length).toBe(1);
    expect(result.error).toBe("provider_unreachable");
  });

  it("handles rate limits as an error (or stale) without leaking details", async () => {
    const provider = new FinnhubCalendarProvider("finnhub-test-key");
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response("{}", { status: 429 })) as typeof fetch;
    const result = await provider.fetchEvents({ from: "2026-03-01", to: "2026-03-07" });
    globalThis.fetch = originalFetch;
    expect(result.ok).toBe(false);
    expect(result.error).toBe("rate_limited");
    expect(result.events).toEqual([]);
  });

  it("rejects malformed payloads as zero events, not fabricated ones", async () => {
    const provider = new FinnhubCalendarProvider("finnhub-test-key");
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response("not-json", { status: 200 })) as typeof fetch;
    const result = await provider.fetchEvents({ from: "2026-04-01", to: "2026-04-07" });
    globalThis.fetch = originalFetch;
    expect(result.ok).toBe(true);
    expect(result.events).toEqual([]);
  });
});

describe("calendar filtering and validation", () => {
  const events: NormalizedCalendarEvent[] = [
    { id: "1", title: "CPI y/y", country: "US", currency: "USD", datetime: "2026-12-02T13:30:00Z", impact: "HIGH", previous: 3, forecast: 2.9, actual: null, source: "Finnhub", fetchedAt: "2026-12-01T00:00:00Z" },
    { id: "2", title: "Trade balance", country: "JP", currency: "JPY", datetime: "2026-12-03T00:00:00Z", impact: "LOW", previous: 1, forecast: null, actual: null, source: "Finnhub", fetchedAt: "2026-12-01T00:00:00Z" },
    { id: "3", title: "Retail sales", country: "GB", currency: "GBP", datetime: "2026-12-04T09:30:00Z", impact: "MEDIUM", previous: 0.5, forecast: 0.4, actual: null, source: "Finnhub", fetchedAt: "2026-12-01T00:00:00Z" },
  ];

  it("filters by currency, impact and search", () => {
    expect(filterEvents(events, { from: "2026-12-01", to: "2026-12-07", currency: "USD" }).length).toBe(1);
    expect(filterEvents(events, { from: "2026-12-01", to: "2026-12-07", impact: "HIGH" })[0]!.id).toBe("1");
    expect(filterEvents(events, { from: "2026-12-01", to: "2026-12-07", search: "trade" }).length).toBe(1);
    expect(filterEvents(events, { from: "2026-12-01", to: "2026-12-07" }).length).toBe(3);
  });

  it("validates date strings strictly", () => {
    expect(isValidDateString("2026-12-01")).toBe(true);
    expect(isValidDateString("2026-13-01")).toBe(false);
    expect(isValidDateString("bogus")).toBe(false);
    expect(isValidDateString(null)).toBe(false);
  });
});
