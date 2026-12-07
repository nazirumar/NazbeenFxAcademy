import { Decimal } from "decimal.js";

/**
 * Performance analytics engine (Phase 07) — pure functions over journal rows.
 *
 * Eligible trades: status CLOSED with a known net result in minor units.
 * OPEN trades never contribute to realized metrics; CANCELLED rows are
 * excluded entirely. All metrics respect the caller's filters — the engine
 * receives exactly the filtered rows. Every amount is in ONE currency;
 * mixed-currency selections return `mixedCurrency` so the UI can show an
 * honest "not enough data" instead of misleading sums.
 */

export interface AnalyticsTradeRow {
  status: "OPEN" | "CLOSED" | "CANCELLED";
  /** Account-currency minor units (null when unknown). */
  netPnlMinor: bigint | null;
  grossPnlMinor: bigint | null;
  plannedRiskMinor: bigint | null;
  realizedRiskMinor: bigint | null;
  /** Student-entered planned risk as a percent of account balance, when recorded. */
  plannedRiskPercent?: string | null;
  /** Decimal string (4dp); null when planned risk is unknown. */
  rMultiple: string | null;
  accountCurrency: string;
  symbol: string;
  strategyId: string | null;
  strategyName?: string | null;
  setupId: string | null;
  session: string | null;
  entryTimeframe: string | null;
  closeAt: Date | null;
  disciplineRating: number | null;
}

export interface AnalyticsFilterInfo {
  from?: Date;
  to?: Date;
  accountIds?: string[];
  symbol?: string;
  strategyId?: string;
  setupId?: string;
  session?: string;
  timeframe?: string;
  /** Preset ranges resolved by the caller into from/to. */
  range?: "ALL" | "TODAY" | "WEEK" | "MONTH" | "CUSTOM";
}

export type MetricValue = { kind: "value"; value: string } | { kind: "no-data"; reason: string };

export interface PerformanceMetrics {
  totalTrades: number;
  closedTrades: number;
  winningTrades: number;
  losingTrades: number;
  breakEvenTrades: number;
  openTrades: number;
  cancelledTrades: number;
  winRatePercent: MetricValue;
  grossProfitMinor: MetricValue;
  grossLossMinor: MetricValue;
  netPnlMinor: MetricValue;
  profitFactor: MetricValue;
  averageWinMinor: MetricValue;
  averageLossMinor: MetricValue;
  averageRMultiple: MetricValue;
  expectancyMinor: MetricValue;
  maxDrawdownMinor: MetricValue;
  maxDrawdownPercent: MetricValue;
  averagePlannedRiskMinor: MetricValue;
  averageRealizedRiskMinor: MetricValue;
  /** Currency of every aggregated metric (when not mixed). */
  currency: string | null;
  mixedCurrency: boolean;
}

function dec(value: string | number | bigint): Decimal {
  return new Decimal(typeof value === "bigint" ? value.toString() : String(value));
}

function value(v: string | number | bigint): MetricValue {
  return { kind: "value", value: typeof v === "bigint" ? v.toString() : String(v) };
}

function noData(reason: string): MetricValue {
  return { kind: "no-data", reason };
}

/** Applies the analytics filters to raw rows (pure; used by pages and tests). */
export function filterTrades(rows: AnalyticsTradeRow[], filters: AnalyticsFilterInfo): AnalyticsTradeRow[] {
  return rows.filter((row) => {
    if (filters.from && (row.closeAt === null || row.closeAt < filters.from)) return false;
    if (filters.to && (row.closeAt === null || row.closeAt > filters.to)) return false;
    if (filters.symbol && row.symbol.toUpperCase() !== filters.symbol.toUpperCase()) return false;
    if (filters.strategyId && row.strategyId !== filters.strategyId) return false;
    if (filters.setupId && row.setupId !== filters.setupId) return false;
    if (filters.session && (row.session ?? "") !== filters.session) return false;
    if (filters.timeframe && (row.entryTimeframe ?? "") !== filters.timeframe) return false;
    return true;
  });
}

/**
 * Computes every performance metric for the given (already filtered) rows.
 * Currency-dependent metrics require a single currency across eligible rows.
 */
export function computePerformanceMetrics(rows: AnalyticsTradeRow[], startingBalanceMinor: bigint | null): PerformanceMetrics {
  const totalTrades = rows.length;
  const openTrades = rows.filter((row) => row.status === "OPEN").length;
  const cancelledTrades = rows.filter((row) => row.status === "CANCELLED").length;
  const eligible = rows.filter((row) => row.status === "CLOSED" && row.netPnlMinor !== null);
  const closedTrades = eligible.length;

  const currencies = new Set(eligible.map((row) => row.accountCurrency.toUpperCase()));
  const mixedCurrency = currencies.size > 1;
  const currency = currencies.size === 1 ? [...currencies][0]! : null;

  const winners = eligible.filter((row) => row.netPnlMinor! > 0n);
  const losers = eligible.filter((row) => row.netPnlMinor! < 0n);
  const breakEven = eligible.filter((row) => row.netPnlMinor === 0n);

  type CurrencyKeys = "winRatePercent" | "grossProfitMinor" | "grossLossMinor" | "netPnlMinor" | "profitFactor" | "averageWinMinor" | "averageLossMinor" | "expectancyMinor" | "maxDrawdownMinor" | "maxDrawdownPercent" | "averageRMultiple" | "averagePlannedRiskMinor" | "averageRealizedRiskMinor";
  const base: Omit<PerformanceMetrics, CurrencyKeys> = {
    totalTrades,
    closedTrades,
    winningTrades: winners.length,
    losingTrades: losers.length,
    breakEvenTrades: breakEven.length,
    openTrades,
    cancelledTrades,
    currency,
    mixedCurrency,
  };

  if (closedTrades === 0) {
    return {
      ...base,
      winRatePercent: noData("No closed trades yet."),
      grossProfitMinor: noData("No closed trades yet."),
      grossLossMinor: noData("No closed trades yet."),
      netPnlMinor: noData("No closed trades yet."),
      profitFactor: noData("No closed trades yet."),
      averageWinMinor: noData("No winning trades yet."),
      averageLossMinor: noData("No losing trades yet."),
      averageRMultiple: noData("No trades with planned risk recorded yet."),
      expectancyMinor: noData("No closed trades yet."),
      maxDrawdownMinor: noData("No closed trades or missing starting balance."),
      maxDrawdownPercent: noData("No closed trades or missing starting balance."),
      averagePlannedRiskMinor: noData("No planned risk recorded yet."),
      averageRealizedRiskMinor: noData("No realized risk recorded yet."),
    };
  }

  const currencyMetricsResult = mixedCurrency
    ? {
        winRatePercent: value(((winners.length / eligible.length) * 100).toFixed(1)),
        grossProfitMinor: noData("Trades span multiple account currencies — filter to one account/currency."),
        grossLossMinor: noData("Trades span multiple account currencies — filter to one account/currency."),
        netPnlMinor: noData("Trades span multiple account currencies — filter to one account/currency."),
        profitFactor: noData("Trades span multiple account currencies — filter to one account/currency."),
        averageWinMinor: noData("Trades span multiple account currencies — filter to one account/currency."),
        averageLossMinor: noData("Trades span multiple account currencies — filter to one account/currency."),
        expectancyMinor: noData("Trades span multiple account currencies — filter to one account/currency."),
        maxDrawdownMinor: noData("Trades span multiple account currencies — filter to one account/currency."),
        maxDrawdownPercent: noData("Trades span multiple account currencies — filter to one account/currency."),
      }
    : currencyMetrics(eligible, winners, losers, currency!, startingBalanceMinor);
  const rRows = eligible.filter((row) => row.rMultiple !== null);
  const plannedRiskRows = eligible.filter((row) => row.plannedRiskMinor !== null && row.plannedRiskMinor! > 0n);
  const realizedRiskRows = eligible.filter((row) => row.realizedRiskMinor !== null);

  return {
    ...base,
    ...currencyMetricsResult,
    averageRMultiple: rRows.length === 0
      ? noData("No trades with planned risk recorded yet.")
      : value(
          rRows
            .reduce((acc, row) => acc.plus(dec(row.rMultiple!)), new Decimal(0))
            .div(rRows.length)
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
            .toString(),
        ),
    averagePlannedRiskMinor: plannedRiskRows.length === 0
      ? noData("No planned risk recorded yet.")
      : value(
          new Decimal(
            plannedRiskRows.reduce((acc, row) => acc + row.plannedRiskMinor!, 0n).toString(),
          )
            .div(plannedRiskRows.length)
            .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
            .toFixed(0),
        ),
    averageRealizedRiskMinor: realizedRiskRows.length === 0
      ? noData("No realized risk recorded yet.")
      : value(
          new Decimal(
            realizedRiskRows.reduce((acc, row) => acc + row.realizedRiskMinor!, 0n).toString(),
          )
            .div(realizedRiskRows.length)
            .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
            .toFixed(0),
        ),
  };
}

/** Currency-dependent metrics (single-currency aggregates only). */
function currencyMetrics(
  eligible: AnalyticsTradeRow[],
  winners: AnalyticsTradeRow[],
  losers: AnalyticsTradeRow[],
  currency: string,
  startingBalanceMinor: bigint | null,
): {
  winRatePercent: MetricValue;
  grossProfitMinor: MetricValue;
  grossLossMinor: MetricValue;
  netPnlMinor: MetricValue;
  profitFactor: MetricValue;
  averageWinMinor: MetricValue;
  averageLossMinor: MetricValue;
  expectancyMinor: MetricValue;
  maxDrawdownMinor: MetricValue;
  maxDrawdownPercent: MetricValue;
} {
  const grossProfit = winners.reduce((acc, row) => acc + row.netPnlMinor!, 0n);
  const grossLoss = losers.reduce((acc, row) => acc + (-row.netPnlMinor!), 0n); // positive magnitude
  const netPnl = eligible.reduce((acc, row) => acc + row.netPnlMinor!, 0n);

  const result = {
    winRatePercent: value(((winners.length / eligible.length) * 100).toFixed(1)),
    grossProfitMinor: value(grossProfit),
    grossLossMinor: value(grossLoss),
    netPnlMinor: value(netPnl),
    profitFactor:
      grossLoss === 0n
        ? grossProfit === 0n
          ? noData("No losing and no winning trades.")
          : value("∞")
        : value(new Decimal(grossProfit.toString()).div(grossLoss.toString()).toDecimalPlaces(2).toFixed(2)),
    averageWinMinor: winners.length === 0 ? noData("No winning trades yet.") : value((grossProfit / BigInt(winners.length)).toString()),
    averageLossMinor: losers.length === 0 ? noData("No losing trades yet.") : value((grossLoss / BigInt(losers.length)).toString()),
    expectancyMinor: value(netPnl), // Σ realized net / eligible count — same value; per-definition documented
    maxDrawdownMinor: noData("Starting balance unknown — set an initial balance on the account."),
    maxDrawdownPercent: noData("Starting balance unknown — set an initial balance on the account."),
  };

  if (startingBalanceMinor !== null && startingBalanceMinor > 0n) {
    const drawdown = computeMaxDrawdown(eligible, startingBalanceMinor);
    result.maxDrawdownMinor = value(drawdown.drawdownMinor.toString());
    result.maxDrawdownPercent = value(drawdown.drawdownPercent);
  }
  return result;
}

/**
 * Maximum drawdown: largest peak-to-trough decline of the realized equity
 * series, chronologically ordered by close time, starting from the account's
 * initial balance. Deposits/withdrawals are NOT modelled (no balance-event
 * tracking in this phase) — the initial balance is the documented starting
 * equity. Percentages are relative to the running peak.
 */
export function computeMaxDrawdown(
  eligible: AnalyticsTradeRow[],
  startingBalanceMinor: bigint,
): { drawdownMinor: bigint; drawdownPercent: string } {
  const ordered = [...eligible]
    .filter((row) => row.closeAt !== null)
    .sort((a, b) => (a.closeAt!.getTime() - b.closeAt!.getTime()));

  let equity = new Decimal(startingBalanceMinor.toString());
  let peak = equity;
  let maxDrawdown = new Decimal(0);
  let maxDrawdownPercent = "0";

  for (const row of ordered) {
    equity = equity.plus(row.netPnlMinor?.toString() ?? "0");
    if (equity.greaterThan(peak)) peak = equity;
    const decline = peak.minus(equity);
    if (decline.greaterThan(maxDrawdown)) {
      maxDrawdown = decline;
      maxDrawdownPercent = peak.isZero()
        ? "0"
        : decline.div(peak).mul(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString();
    }
  }

  return {
    drawdownMinor: BigInt(maxDrawdown.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0)),
    drawdownPercent: maxDrawdownPercent,
  };
}

// ---------------------------------------------------------------------------
// Breakdowns for charts and tables
// ---------------------------------------------------------------------------

export interface GroupBreakdown {
  key: string;
  label: string;
  trades: number;
  wins: number;
  losses: number;
  netPnlMinor: bigint;
  currency: string | null;
}

/** Groups eligible closed trades by a row field (instrument/strategy/session). */
export function breakdownBy(
  rows: AnalyticsTradeRow[],
  selector: (row: AnalyticsTradeRow) => { key: string; label: string } | null,
): GroupBreakdown[] {
  const groups = new Map<string, GroupBreakdown>();
  for (const row of rows) {
    if (row.status !== "CLOSED" || row.netPnlMinor === null) continue;
    const selected = selector(row);
    if (!selected) continue;
    const existing = groups.get(selected.key) ?? {
      key: selected.key,
      label: selected.label,
      trades: 0,
      wins: 0,
      losses: 0,
      netPnlMinor: 0n,
      currency: row.accountCurrency,
    };
    existing.trades += 1;
    if (row.netPnlMinor > 0n) existing.wins += 1;
    else if (row.netPnlMinor < 0n) existing.losses += 1;
    existing.netPnlMinor += row.netPnlMinor;
    if (existing.currency !== row.accountCurrency) existing.currency = null;
    groups.set(selected.key, existing);
  }
  return [...groups.values()].sort((a, b) => (a.netPnlMinor > b.netPnlMinor ? -1 : 1));
}

export interface DailyPnlPoint {
  date: string; // YYYY-MM-DD in the requested timezone
  trades: number;
  wins: number;
  losses: number;
  netPnlMinor: bigint;
  currency: string | null;
}

/** Daily realized P&L series (equity-curve/P&L charts), keyed in a timezone. */
export function dailyPnlSeries(
  rows: AnalyticsTradeRow[],
  timezone: string,
): DailyPnlPoint[] {
  const days = new Map<string, DailyPnlPoint>();
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  for (const row of rows) {
    if (row.status !== "CLOSED" || row.netPnlMinor === null || row.closeAt === null) continue;
    const date = formatter.format(row.closeAt);
    const point = days.get(date) ?? { date, trades: 0, wins: 0, losses: 0, netPnlMinor: 0n, currency: row.accountCurrency };
    point.trades += 1;
    if (row.netPnlMinor > 0n) point.wins += 1;
    else if (row.netPnlMinor < 0n) point.losses += 1;
    point.netPnlMinor += row.netPnlMinor;
    if (point.currency !== row.accountCurrency) point.currency = null;
    days.set(date, point);
  }
  return [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Cumulative equity points (equity curve), including the starting balance. */
export function equityCurve(
  rows: AnalyticsTradeRow[],
  startingBalanceMinor: bigint | null,
  timezone: string,
): { date: string; equityMinor: string }[] {
  if (startingBalanceMinor === null) return [];
  const daily = dailyPnlSeries(rows, timezone);
  const points: { date: string; equityMinor: string }[] = [
    { date: daily.length > 0 ? beforeFirst(daily[0]!.date) : today(timezone), equityMinor: startingBalanceMinor.toString() },
  ];
  let equity = new Decimal(startingBalanceMinor.toString());
  for (const point of daily) {
    equity = equity.plus(point.netPnlMinor.toString());
    points.push({ date: point.date, equityMinor: equity.toFixed(0) });
  }
  return points;
}

function beforeFirst(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function today(timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** R-multiple distribution buckets for the histogram. */
export function rMultipleDistribution(rows: AnalyticsTradeRow[]): { bucket: string; count: number }[] {
  const buckets = [
    { bucket: "≤ −2R", min: -Infinity, max: -2 },
    { bucket: "−2R…−1R", min: -2, max: -1 },
    { bucket: "−1R…0R", min: -1, max: 0 },
    { bucket: "0R…1R", min: 0, max: 1 },
    { bucket: "1R…2R", min: 1, max: 2 },
    { bucket: "2R…3R", min: 2, max: 3 },
    { bucket: "≥ 3R", min: 3, max: Infinity },
  ] as const;
  const counts = buckets.map((bucket) => ({ bucket: bucket.bucket, count: 0 }));
  let total = 0;
  for (const row of rows) {
    if (row.status !== "CLOSED" || row.rMultiple === null) continue;
    const r = new Decimal(row.rMultiple).toNumber();
    const index = buckets.findIndex((bucket) => r > bucket.min && r <= bucket.max);
    if (index >= 0) {
      counts[index]!.count += 1;
      total += 1;
    }
  }
  return total === 0 ? [] : counts.filter((bucket) => bucket.count > 0);
}

/** Win/loss distribution counts (for the donut/summary). */
export function winLossDistribution(rows: AnalyticsTradeRow[]): { wins: number; losses: number; breakEven: number } {
  let wins = 0;
  let losses = 0;
  let breakEven = 0;
  for (const row of rows) {
    if (row.status !== "CLOSED" || row.netPnlMinor === null) continue;
    if (row.netPnlMinor > 0n) wins += 1;
    else if (row.netPnlMinor < 0n) losses += 1;
    else breakEven += 1;
  }
  return { wins, losses, breakEven };
}
