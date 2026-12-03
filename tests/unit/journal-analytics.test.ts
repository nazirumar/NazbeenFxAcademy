import { describe, expect, it } from "vitest";
import {
  breakdownBy,
  computeMaxDrawdown,
  computePerformanceMetrics,
  dailyPnlSeries,
  equityCurve,
  filterTrades,
  rMultipleDistribution,
  winLossDistribution,
  type AnalyticsTradeRow,
} from "@/modules/journal/analytics";

function trade(overrides: Partial<AnalyticsTradeRow> = {}): AnalyticsTradeRow {
  return {
    status: "CLOSED",
    netPnlMinor: 10000n,
    grossPnlMinor: 10000n,
    plannedRiskMinor: 5000n,
    realizedRiskMinor: 5000n,
    rMultiple: "2.0000",
    accountCurrency: "USD",
    symbol: "EURUSD",
    strategyId: "s1",
    strategyName: "London Sweep",
    setupId: null,
    session: "LONDON",
    entryTimeframe: "M15",
    closeAt: new Date("2026-03-10T10:00:00Z"),
    disciplineRating: 8,
    ...overrides,
  };
}

describe("analytics filters", () => {
  const rows = [
    trade(),
    trade({ symbol: "XAUUSD", closeAt: new Date("2026-03-11T10:00:00Z") }),
    trade({ strategyId: "s2", session: "NEW_YORK" }),
    trade({ status: "OPEN", closeAt: null }),
  ];

  it("filters by symbol, strategy, session and date range", () => {
    expect(filterTrades(rows, { symbol: "eurusd" }).length).toBe(3);
    expect(filterTrades(rows, { strategyId: "s2" }).length).toBe(1);
    expect(filterTrades(rows, { session: "LONDON" }).filter((row) => row.status === "CLOSED").length).toBe(2);
    expect(
      filterTrades(rows, { from: new Date("2026-03-11T00:00:00Z") }).filter((row) => row.status === "CLOSED").length,
    ).toBe(1);
  });

  it("keeps open trades visible for totals but they never reach realized metrics", () => {
    const metrics = computePerformanceMetrics(filterTrades(rows, {}), null);
    expect(metrics.totalTrades).toBe(4);
    expect(metrics.openTrades).toBe(1);
    expect(metrics.closedTrades).toBe(3);
  });
});

describe("performance metrics", () => {
  it("computes win rate, profit factor, expectancy and averages", () => {
    const rows = [
      trade({ netPnlMinor: 20000n, rMultiple: "2.0000" }),
      trade({ netPnlMinor: -10000n, rMultiple: "-1.0000" }),
      trade({ netPnlMinor: 5000n, rMultiple: "1.0000" }),
      trade({ netPnlMinor: 0n, rMultiple: null }),
    ];
    const metrics = computePerformanceMetrics(rows, 1000000n);
    expect(metrics.closedTrades).toBe(4);
    expect(metrics.winningTrades).toBe(2);
    expect(metrics.losingTrades).toBe(1);
    expect(metrics.breakEvenTrades).toBe(1);
    expect(metrics.winRatePercent).toEqual({ kind: "value", value: "50.0" });
    expect(metrics.grossProfitMinor).toEqual({ kind: "value", value: "25000" });
    expect(metrics.grossLossMinor).toEqual({ kind: "value", value: "10000" });
    expect(metrics.netPnlMinor).toEqual({ kind: "value", value: "15000" });
    expect(metrics.profitFactor).toEqual({ kind: "value", value: "2.50" });
    expect(metrics.averageWinMinor).toEqual({ kind: "value", value: "12500" });
    expect(metrics.averageLossMinor).toEqual({ kind: "value", value: "10000" });
    // Expectancy = Σ realized net / eligible count (definition from the spec).
    expect(metrics.expectancyMinor).toEqual({ kind: "value", value: "15000" });
    // Average R over trades that HAVE an R-multiple (nulls excluded): 2−1+1 = 2 → /3.
    expect(metrics.averageRMultiple).toEqual({ kind: "value", value: "0.67" });
  });

  it("computes maximum drawdown as the largest peak-to-trough decline", () => {
    // Equity: 1000 → 1200 → 900 → 1100 → 800 (trough) → peak 1200, max DD 400.
    const rows = [
      trade({ netPnlMinor: 200000n, closeAt: new Date("2026-01-02T00:00:00Z") }), // 1200k minor
      trade({ netPnlMinor: -300000n, closeAt: new Date("2026-01-03T00:00:00Z") }), // 900k
      trade({ netPnlMinor: 200000n, closeAt: new Date("2026-01-04T00:00:00Z") }), // 1100k
      trade({ netPnlMinor: -300000n, closeAt: new Date("2026-01-05T00:00:00Z") }), // 800k
    ];
    const drawdown = computeMaxDrawdown(rows, 1000000n, "USD");
    expect(drawdown.drawdownMinor).toBe(400000n);
    expect(drawdown.drawdownPercent).toBe("33.33");
    const metrics = computePerformanceMetrics(rows, 1000000n);
    expect(metrics.maxDrawdownMinor).toEqual({ kind: "value", value: "400000" });
  });

  it("reports no-loss / no-win / no-trades cases honestly", () => {
    const allWinners = [trade({ netPnlMinor: 10000n })];
    const metrics = computePerformanceMetrics(allWinners, 100000n);
    expect(metrics.profitFactor).toEqual({ kind: "value", value: "∞" });
    expect(metrics.averageLossMinor).toEqual({ kind: "no-data", reason: "No losing trades yet." });

    const empty = computePerformanceMetrics([], null);
    expect(empty.closedTrades).toBe(0);
    expect(empty.winRatePercent).toEqual({ kind: "no-data", reason: "No closed trades yet." });
    expect(empty.maxDrawdownMinor).toEqual({ kind: "no-data", reason: "No closed trades or missing starting balance." });
    expect(empty.netPnlMinor).toEqual({ kind: "no-data", reason: "No closed trades yet." });
  });

  it("marks mixed currencies instead of summing misleading amounts", () => {
    const rows = [
      trade({ accountCurrency: "USD" }),
      trade({ accountCurrency: "NGN", netPnlMinor: 50000000n }),
    ];
    const metrics = computePerformanceMetrics(rows, null);
    expect(metrics.mixedCurrency).toBe(true);
    expect(metrics.currency).toBeNull();
    expect(metrics.netPnlMinor.kind).toBe("no-data");
  });

  it("requires a starting balance for drawdown", () => {
    const metrics = computePerformanceMetrics([trade()], null);
    expect(metrics.maxDrawdownMinor).toEqual({
      kind: "no-data",
      reason: "Starting balance unknown — set an initial balance on the account.",
    });
  });

  it("computes planned/realized risk averages over rows that have them", () => {
    const rows = [
      trade({ plannedRiskMinor: 5000n, realizedRiskMinor: 5000n }),
      trade({ plannedRiskMinor: 15000n, realizedRiskMinor: 15000n }),
      trade({ plannedRiskMinor: null, realizedRiskMinor: null }),
    ];
    const metrics = computePerformanceMetrics(rows, null);
    expect(metrics.averagePlannedRiskMinor).toEqual({ kind: "value", value: "10000" });
    expect(metrics.averageRealizedRiskMinor).toEqual({ kind: "value", value: "10000" });
  });

  it("computes a full-losers profile without crashing", () => {
    const rows = [trade({ netPnlMinor: -10000n, rMultiple: "-1.0000" })];
    const metrics = computePerformanceMetrics(rows, 100000n);
    expect(metrics.winRatePercent).toEqual({ kind: "value", value: "0.0" });
    expect(metrics.profitFactor).toEqual({ kind: "value", value: "0.00" });
    expect(metrics.averageWinMinor).toEqual({ kind: "no-data", reason: "No winning trades yet." });
  });
});

describe("breakdowns and series", () => {
  const rows = [
    trade({ netPnlMinor: 20000n, symbol: "EURUSD", session: "LONDON" }),
    trade({ netPnlMinor: -10000n, symbol: "XAUUSD", session: "LONDON", strategyId: "s2", strategyName: "Gold" }),
    trade({ netPnlMinor: -5000n, symbol: "EURUSD", session: "NEW_YORK" }),
    trade({ status: "OPEN", netPnlMinor: null, closeAt: null }),
  ];

  it("groups by instrument and strategy with mixed-currency honesty", () => {
    const bySymbol = breakdownBy(rows, (row) => ({ key: row.symbol, label: row.symbol }));
    expect(bySymbol.find((group) => group.key === "EURUSD")?.netPnlMinor).toBe(15000n);
    expect(bySymbol.find((group) => group.key === "EURUSD")?.wins).toBe(1);
    expect(bySymbol.find((group) => group.key === "XAUUSD")?.losses).toBe(1);
    const byStrategy = breakdownBy(rows, (row) => ({ key: row.strategyId!, label: row.strategyName ?? "" }));
    expect(byStrategy.length).toBe(2);
  });

  it("builds a daily P&L series in the requested timezone", () => {
    const tzRows = [
      trade({ netPnlMinor: 10000n, closeAt: new Date("2026-03-10T23:30:00Z") }), // Mar 10 in UTC, Mar 11 in +11
      trade({ netPnlMinor: -4000n, closeAt: new Date("2026-03-10T23:30:00Z") }),
    ];
    const utc = dailyPnlSeries(tzRows, "UTC");
    expect(utc[0]!.date).toBe("2026-03-10");
    expect(utc[0]!.netPnlMinor).toBe(6000n);
    const sydney = dailyPnlSeries(tzRows, "Australia/Sydney");
    expect(sydney[0]!.date).toBe("2026-03-11"); // close lands on the next local day
  });

  it("builds an equity curve starting from the initial balance", () => {
    // All three closed rows settle on Mar 10 UTC → start + 1 daily point.
    const curve = equityCurve(rows, 500000n, "UTC");
    expect(curve.length).toBe(2);
    expect(curve[0]!.equityMinor).toBe("500000");
    expect(curve[1]!.equityMinor).toBe("505000"); // 500000 + 20000 − 10000 − 5000
  });

  it("buckets the R-multiple distribution", () => {
    const distribution = rMultipleDistribution([
      trade({ rMultiple: "2.5000" }),
      trade({ rMultiple: "-1.2000" }),
      trade({ rMultiple: "0.5000" }),
      trade({ status: "OPEN", rMultiple: null }),
    ]);
    expect(distribution.find((bucket) => bucket.bucket === "2R…3R")?.count).toBe(1);
    expect(distribution.find((bucket) => bucket.bucket === "−2R…−1R")?.count).toBe(1);
  });

  it("counts the win/loss/break-even distribution", () => {
    const distribution = winLossDistribution(rows);
    expect(distribution).toEqual({ wins: 1, losses: 2, breakEven: 0 });
  });
});
