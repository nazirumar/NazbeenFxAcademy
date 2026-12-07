import { describe, expect, it } from "vitest";
import {
  buildMonthGrid,
  disciplineTrend,
  groupByCloseDay,
  mistakeFrequencies,
  mistakesByMonth,
  mistakesByStrategy,
  monthLabel,
  reviewPeriodSummary,
  ruleAdherence,
  shiftMonth,
  weekKey,
  type MistakeRow,
} from "@/modules/journal/reports";
import type { AnalyticsTradeRow } from "@/modules/journal/analytics";

function closedTrade(overrides: Partial<AnalyticsTradeRow> = {}): AnalyticsTradeRow {
  return {
    status: "CLOSED",
    netPnlMinor: 10000n,
    grossPnlMinor: null,
    plannedRiskMinor: 5000n,
    realizedRiskMinor: 5000n,
    rMultiple: "2.0000",
    accountCurrency: "USD",
    symbol: "EURUSD",
    strategyId: "s1",
    setupId: null,
    session: "LONDON",
    entryTimeframe: "M15",
    closeAt: new Date("2026-03-10T10:00:00Z"),
    disciplineRating: 8,
    ...overrides,
  };
}

describe("trading calendar", () => {
  it("attributes realized P&L to the LOCAL close day across timezones", () => {
    // 2026-03-10T14:00Z is Mar 10 in UTC but Mar 11 in Sydney (+11).
    const rows = [
      closedTrade({ netPnlMinor: 20000n, closeAt: new Date("2026-03-10T14:00:00Z") }),
      closedTrade({ netPnlMinor: -5000n, closeAt: new Date("2026-03-10T14:00:00Z") }),
      closedTrade({ status: "OPEN", netPnlMinor: null, closeAt: null }),
    ];
    const utc = groupByCloseDay(rows, "UTC");
    expect(utc.get("2026-03-10")?.trades).toBe(2);
    expect(utc.get("2026-03-10")?.netPnlMinor).toBe(15000n);
    expect(utc.get("2026-03-10")?.wins).toBe(1);
    expect(utc.get("2026-03-10")?.losses).toBe(1);

    const sydney = groupByCloseDay(rows, "Australia/Sydney");
    expect(sydney.get("2026-03-11")?.trades).toBe(2);
    expect(sydney.has("2026-03-10")).toBe(false);
  });

  it("builds a Monday-first month grid with weekend and in-month flags", () => {
    const grid = buildMonthGrid("2026-03-01", groupByCloseDay([closedTrade()], "UTC"));
    expect(grid[0]![0]!.date).toBe("2026-02-23"); // Monday before Mar 1 (Sunday)
    expect(grid[0]![0]!.inMonth).toBe(false);
    const march1 = grid.flat().find((cell) => cell.date === "2026-03-01")!;
    expect(march1.weekend).toBe(true); // Sunday
    const march10 = grid.flat().find((cell) => cell.date === "2026-03-10")!;
    expect(march10.day?.netPnlMinor).toBe(10000n);
    expect(march10.weekend).toBe(false);
  });

  it("navigates months and labels them", () => {
    expect(shiftMonth("2026-01-31", 1)).toBe("2026-02-01");
    expect(shiftMonth("2026-03-15", -1)).toBe("2026-02-01");
    expect(shiftMonth("2026-12-01", 1)).toBe("2027-01-01");
    expect(monthLabel("2026-03-01")).toBe("March 2026");
  });
});

describe("mistake reports", () => {
  const mistakes: MistakeRow[] = [
    { label: "Revenge trading", strategyId: "s1", closeAt: new Date("2026-03-05T10:00:00Z"), disciplineRating: 4, status: "CLOSED" },
    { label: "Revenge trading", strategyId: "s1", closeAt: new Date("2026-03-12T10:00:00Z"), disciplineRating: 6, status: "CLOSED" },
    { label: "Overtrading", strategyId: "s2", closeAt: new Date("2026-03-08T10:00:00Z"), disciplineRating: 5, status: "CLOSED" },
    { label: "Ignored stop-loss", strategyId: null, closeAt: new Date("2026-02-20T10:00:00Z"), disciplineRating: 3, status: "CLOSED" },
  ];

  it("ranks the most frequent mistakes with average discipline", () => {
    const frequencies = mistakeFrequencies(mistakes);
    expect(frequencies[0]!.label).toBe("Revenge trading");
    expect(frequencies[0]!.count).toBe(2);
    expect(frequencies[0]!.averageDiscipline).toBe("5.0");
  });

  it("groups mistakes by month and by strategy", () => {
    const byMonth = mistakesByMonth(mistakes);
    expect(byMonth.find((entry) => entry.month === "2026-03")?.count).toBe(3);
    expect(byMonth.find((entry) => entry.month === "2026-02")?.count).toBe(1);
    const byStrategy = mistakesByStrategy(mistakes, new Map([["s1", "London Sweep"], ["s2", "Gold"]]));
    expect(byStrategy[0]!.label).toBe("London Sweep");
    expect(byStrategy[0]!.count).toBe(2);
    expect(byStrategy.find((entry) => entry.label === "No strategy")?.count).toBe(1);
  });

  it("tracks the discipline trend per month", () => {
    const rows = [
      closedTrade({ disciplineRating: 8, closeAt: new Date("2026-03-02T00:00:00Z") }),
      closedTrade({ disciplineRating: 6, closeAt: new Date("2026-03-20T00:00:00Z") }),
      closedTrade({ disciplineRating: null, closeAt: new Date("2026-03-21T00:00:00Z") }),
    ];
    const trend = disciplineTrend(rows);
    expect(trend.find((point) => point.month === "2026-03")?.averageRating).toBe("7.0");
    expect(trend.find((point) => point.month === "2026-03")?.trades).toBe(3);
  });
});

describe("rule adherence", () => {
  it("counts days exceeding the max-trades-per-day rule", () => {
    const rows = [
      closedTrade({ closeAt: new Date("2026-03-10T09:00:00Z") }),
      closedTrade({ closeAt: new Date("2026-03-10T11:00:00Z") }),
      closedTrade({ closeAt: new Date("2026-03-10T15:00:00Z") }),
      closedTrade({ closeAt: new Date("2026-03-11T09:00:00Z") }),
    ];
    const checks = ruleAdherence([{ ruleType: "MAX_TRADES_PER_DAY", limit: 2 }], rows, "UTC");
    expect(checks[0]!.breaches).toBe(1);
    expect(checks[0]!.detail).toContain("1 day(s)");
  });

  it("counts days breaching the daily loss limit (per currency)", () => {
    const rows = [
      closedTrade({ netPnlMinor: -80000n, closeAt: new Date("2026-03-10T09:00:00Z") }),
      closedTrade({ netPnlMinor: -30000n, closeAt: new Date("2026-03-11T09:00:00Z") }),
      closedTrade({ netPnlMinor: -5000000n, accountCurrency: "NGN", closeAt: new Date("2026-03-12T09:00:00Z") }),
    ];
    const checks = ruleAdherence([{ ruleType: "DAILY_LOSS_LIMIT", limitMinor: 50000n, currency: "USD" }], rows, "UTC");
    expect(checks[0]!.breaches).toBe(1); // only the −800 day; NGN is a different currency
  });

  it("never breaches without data", () => {
    const checks = ruleAdherence([{ ruleType: "MAX_TRADES_PER_DAY", limit: 2 }], [], "UTC");
    expect(checks[0]!.breaches).toBe(0);
  });

  it("counts trades above the planned risk cap and ignores unrecorded risk", () => {
    const rows = [
      closedTrade({ plannedRiskPercent: "0.5" }),
      closedTrade({ plannedRiskPercent: "2.5" }),
      closedTrade({ plannedRiskPercent: null }),
    ];
    const checks = ruleAdherence([{ ruleType: "MAX_RISK_PER_TRADE", limitPercent: 1 }], rows, "UTC");
    expect(checks[0]!.breaches).toBe(1);
    expect(checks[0]!.detail).toContain("1 of 2");
  });
});

describe("review summaries", () => {
  it("summarizes actual journal data for the period (no fabrication)", () => {
    const rows = [
      closedTrade({ netPnlMinor: 20000n, rMultiple: "2.0000", closeAt: new Date("2026-03-06T00:00:00Z") }),
      closedTrade({ netPnlMinor: -10000n, rMultiple: "-1.0000", closeAt: new Date("2026-03-10T00:00:00Z") }),
      closedTrade({ netPnlMinor: 5000n, closeAt: new Date("2026-04-02T00:00:00Z") }), // outside
      closedTrade({ status: "OPEN", netPnlMinor: null, closeAt: null }),
    ];
    const mistakes: MistakeRow[] = [
      { label: "Revenge trading", strategyId: "s1", closeAt: new Date("2026-03-06T00:00:00Z"), disciplineRating: 4, status: "CLOSED" },
    ];
    const summary = reviewPeriodSummary(rows, mistakes, new Date("2026-03-01T00:00:00Z"), new Date("2026-03-31T23:59:59Z"));
    expect(summary.closedTrades).toBe(2);
    expect(summary.winningTrades).toBe(1);
    expect(summary.netPnlMinor).toBe(10000n);
    expect(summary.winRatePercent).toBe("50.0");
    expect(summary.averageRMultiple).toBe("0.50");
    expect(summary.topMistakes[0]!.label).toBe("Revenge trading");
    expect(summary.hasData).toBe(true);
  });

  it("reports no data honestly for an empty period", () => {
    const summary = reviewPeriodSummary([], [], new Date("2026-03-01T00:00:00Z"), new Date("2026-03-31T00:00:00Z"));
    expect(summary.hasData).toBe(false);
    expect(summary.closedTrades).toBe(0);
    expect(summary.winRatePercent).toBeNull();
  });

  it("derives ISO week keys for weekly reviews", () => {
    expect(weekKey(new Date("2026-01-01T12:00:00Z"))).toBe("2026-W01");
    expect(weekKey(new Date("2026-03-10T12:00:00Z"))).toBe("2026-W11");
  });
});
