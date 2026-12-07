import { Decimal } from "decimal.js";
import type { AnalyticsTradeRow } from "@/modules/journal/analytics";

/**
 * Reporting helpers (Phase 07): trading calendar grouping, discipline and
 * mistake reports, and review-period summaries. Pure functions over journal
 * rows — the UI never aggregates anything itself.
 */

// ---------------------------------------------------------------------------
// Trading calendar
// ---------------------------------------------------------------------------

export interface CalendarDay {
  /** YYYY-MM-DD in the requested timezone (the user's local trading day). */
  date: string;
  trades: number;
  wins: number;
  losses: number;
  netPnlMinor: bigint;
  currency: string | null;
}

/**
 * Groups realized results by the LOCAL calendar day of the trade's CLOSE
 * time (realized P&L belongs to the day the trade closed). Boundary
 * correctness comes from Intl timezone formatting — no offset math.
 */
export function groupByCloseDay(rows: AnalyticsTradeRow[], timezone: string): Map<string, CalendarDay> {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const days = new Map<string, CalendarDay>();
  for (const row of rows) {
    if (row.status !== "CLOSED" || row.netPnlMinor === null || row.closeAt === null) continue;
    const date = formatter.format(row.closeAt);
    const day = days.get(date) ?? { date, trades: 0, wins: 0, losses: 0, netPnlMinor: 0n, currency: row.accountCurrency };
    day.trades += 1;
    if (row.netPnlMinor > 0n) day.wins += 1;
    else if (row.netPnlMinor < 0n) day.losses += 1;
    day.netPnlMinor += row.netPnlMinor;
    if (day.currency !== row.accountCurrency) day.currency = null;
    days.set(date, day);
  }
  return days;
}

export interface MonthCell {
  date: string;
  inMonth: boolean;
  weekend: boolean;
  day: CalendarDay | null;
}

/**
 * Builds a month grid (Monday-first) for the calendar view. `month` is the
 * first day of the month in the user's timezone as YYYY-MM-DD.
 */
export function buildMonthGrid(month: string, days: Map<string, CalendarDay>): MonthCell[][] {
  const first = new Date(`${month}T00:00:00Z`);
  const year = first.getUTCFullYear();
  const monthIndex = first.getUTCMonth();
  const grid: MonthCell[][] = [];
  const cursor = new Date(Date.UTC(year, monthIndex, 1));
  // Shift back to Monday.
  const weekday = (cursor.getUTCDay() + 6) % 7;
  cursor.setUTCDate(cursor.getUTCDate() - weekday);

  for (let week = 0; week < 6; week += 1) {
    const row: MonthCell[] = [];
    for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
      const date = cursor.toISOString().slice(0, 10);
      const inMonth = cursor.getUTCMonth() === monthIndex;
      const weekend = cursor.getUTCDay() === 0 || cursor.getUTCDay() === 6;
      row.push({ date, inMonth, weekend, day: days.get(date) ?? null });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    grid.push(row);
    if (week >= 4 && cursor.getUTCMonth() !== monthIndex) break;
  }
  return grid;
}

/** Resolves "previous/next month" navigation keys (YYYY-MM-DD of day 1). */
export function shiftMonth(month: string, delta: number): string {
  const first = new Date(`${month}T00:00:00Z`);
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + delta, 1)).toISOString().slice(0, 10);
}

export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat("en", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(`${month}T00:00:00Z`));
}

// ---------------------------------------------------------------------------
// Discipline & mistakes
// ---------------------------------------------------------------------------

export interface MistakeRow {
  label: string;
  strategyId: string | null;
  /** ISO instant of the trade's close (mistakes attach to trades). */
  closeAt: Date | null;
  disciplineRating: number | null;
  status: "OPEN" | "CLOSED" | "CANCELLED";
}

export interface MistakeFrequency {
  label: string;
  count: number;
  /** Average discipline rating across trades carrying this mistake (1–10). */
  averageDiscipline: string | null;
}

/** Most frequent mistakes across the given rows. */
export function mistakeFrequencies(mistakes: MistakeRow[]): MistakeFrequency[] {
  const groups = new Map<string, { count: number; disciplineSum: Decimal; disciplineCount: number }>();
  for (const mistake of mistakes) {
    const entry = groups.get(mistake.label) ?? { count: 0, disciplineSum: new Decimal(0), disciplineCount: 0 };
    entry.count += 1;
    if (mistake.disciplineRating !== null && mistake.disciplineRating >= 1 && mistake.disciplineRating <= 10) {
      entry.disciplineSum = entry.disciplineSum.plus(mistake.disciplineRating);
      entry.disciplineCount += 1;
    }
    groups.set(mistake.label, entry);
  }
  return [...groups.entries()]
    .map(([label, entry]) => ({
      label,
      count: entry.count,
      averageDiscipline:
        entry.disciplineCount > 0
          ? entry.disciplineSum.div(entry.disciplineCount).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed(1)
          : null,
    }))
    .sort((a, b) => b.count - a.count);
}

/** Mistakes grouped by calendar month of the trade's close (YYYY-MM). */
export function mistakesByMonth(mistakes: MistakeRow[]): { month: string; count: number }[] {
  const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", year: "numeric", month: "2-digit" });
  const groups = new Map<string, number>();
  for (const mistake of mistakes) {
    const key = mistake.closeAt !== null ? formatter.format(mistake.closeAt) : "undated";
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  return [...groups.entries()].map(([month, count]) => ({ month, count })).sort((a, b) => (a.month < b.month ? -1 : 1));
}

/** Mistakes grouped by strategy (null strategy shown as "No strategy"). */
export function mistakesByStrategy(mistakes: MistakeRow[], strategyNames: Map<string, string>): { key: string; label: string; count: number }[] {
  const groups = new Map<string, { label: string; count: number }>();
  for (const mistake of mistakes) {
    const key = mistake.strategyId ?? "__none";
    const label = mistake.strategyId ? (strategyNames.get(mistake.strategyId) ?? "Unknown strategy") : "No strategy";
    const entry = groups.get(key) ?? { label, count: 0 };
    entry.count += 1;
    groups.set(key, entry);
  }
  return [...groups.entries()].map(([key, entry]) => ({ key, label: entry.label, count: entry.count })).sort((a, b) => b.count - a.count);
}

export interface DisciplineTrendPoint {
  month: string;
  /** Average discipline rating for the month (1–10), null without ratings. */
  averageRating: string | null;
  mistakes: number;
  trades: number;
}

/** Discipline score trend by month: average rating + mistake density. */
export function disciplineTrend(
  rows: AnalyticsTradeRow[],
): DisciplineTrendPoint[] {
  const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", year: "numeric", month: "2-digit" });
  const groups = new Map<string, { ratingSum: Decimal; ratingCount: number; trades: number }>();
  for (const row of rows) {
    if (row.closeAt === null) continue;
    const key = formatter.format(row.closeAt);
    const entry = groups.get(key) ?? { ratingSum: new Decimal(0), ratingCount: 0, trades: 0 };
    entry.trades += 1;
    if (row.disciplineRating !== null && row.disciplineRating >= 1 && row.disciplineRating <= 10) {
      entry.ratingSum = entry.ratingSum.plus(row.disciplineRating);
      entry.ratingCount += 1;
    }
    groups.set(key, entry);
  }
  return [...groups.entries()]
    .map(([month, entry]) => ({
      month,
      averageRating: entry.ratingCount > 0 ? entry.ratingSum.div(entry.ratingCount).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed(1) : null,
      mistakes: 0,
      trades: entry.trades,
    }))
    .sort((a, b) => (a.month < b.month ? -1 : 1));
}

export interface RuleAdherenceCheck {
  ruleType: string;
  label: string;
  breaches: number;
  detail: string;
}

export type PersonalRule =
  | { ruleType: "MAX_TRADES_PER_DAY"; limit: number }
  | { ruleType: "DAILY_LOSS_LIMIT"; limitMinor: bigint; currency: string }
  | { ruleType: "MAX_RISK_PER_TRADE"; limitPercent: number }
  | { ruleType: "PREFERRED_SESSIONS"; sessions: string[] }
  | { ruleType: "REQUIRED_ENTRY_CONFIRMATION"; value: string }
  | { ruleType: "MIN_RISK_REWARD"; ratio: number };

/**
 * Rule adherence (educational tracking only — these are personal
 * preferences, never broker-enforced restrictions and never psychological
 * judgments). Returns breach counts for the numeric rules.
 */
export function ruleAdherence(
  rules: PersonalRule[],
  rows: AnalyticsTradeRow[],
  timezone: string,
): RuleAdherenceCheck[] {
  const checks: RuleAdherenceCheck[] = [];
  const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" });

  for (const rule of rules) {
    if (rule.ruleType === "MAX_TRADES_PER_DAY" && typeof rule.limit === "number") {
      const perDay = new Map<string, number>();
      for (const row of rows) {
        if (row.status !== "CLOSED" || row.closeAt === null) continue;
        const key = formatter.format(row.closeAt);
        perDay.set(key, (perDay.get(key) ?? 0) + 1);
      }
      const breaches = [...perDay.values()].filter((count) => count > rule.limit).length;
      checks.push({
        ruleType: rule.ruleType,
        label: `Max ${rule.limit} trades per day`,
        breaches,
        detail: `${breaches} day(s) exceeded the limit`,
      });
    }
    if (rule.ruleType === "DAILY_LOSS_LIMIT" && typeof rule.limitMinor === "bigint") {
      const perDay = new Map<string, bigint>();
      for (const row of rows) {
        if (row.status !== "CLOSED" || row.netPnlMinor === null || row.closeAt === null) continue;
        if (row.accountCurrency.toUpperCase() !== rule.currency.toUpperCase()) continue;
        const key = formatter.format(row.closeAt);
        perDay.set(key, (perDay.get(key) ?? 0n) + row.netPnlMinor);
      }
      const breaches = [...perDay.values()].filter((net) => net < -rule.limitMinor).length;
      checks.push({
        ruleType: rule.ruleType,
        label: `Daily loss limit (${rule.currency})`,
        breaches,
        detail: `${breaches} day(s) exceeded the limit`,
      });
    }
    if (rule.ruleType === "MAX_RISK_PER_TRADE" && typeof rule.limitPercent === "number") {
      const recorded = rows.filter(
        (row) => row.plannedRiskPercent !== null && row.plannedRiskPercent !== undefined,
      );
      const breaches = recorded.filter((row) => Number(row.plannedRiskPercent) > rule.limitPercent).length;
      checks.push({
        ruleType: rule.ruleType,
        label: `Max ${rule.limitPercent}% risk per trade`,
        breaches,
        detail:
          recorded.length === 0
            ? "No planned risk percentages recorded yet"
            : `${breaches} of ${recorded.length} trade(s) exceeded the cap`,
      });
    }
  }
  return checks;
}

// ---------------------------------------------------------------------------
// Review period summary (actual journal data, never fabricated)
// ---------------------------------------------------------------------------

export interface ReviewPeriodSummary {
  periodStart: Date;
  periodEnd: Date;
  closedTrades: number;
  winningTrades: number;
  losingTrades: number;
  netPnlMinor: bigint;
  currency: string | null;
  winRatePercent: string | null;
  averageRMultiple: string | null;
  topMistakes: { label: string; count: number }[];
  disciplineAverage: string | null;
  hasData: boolean;
}

/** Summarizes actual journal data for a review period (weekly/monthly). */
export function reviewPeriodSummary(
  rows: AnalyticsTradeRow[],
  mistakes: MistakeRow[],
  periodStart: Date,
  periodEnd: Date,
): ReviewPeriodSummary {
  const inPeriod = rows.filter(
    (row) => row.closeAt !== null && row.closeAt >= periodStart && row.closeAt <= periodEnd,
  );
  const closed = inPeriod.filter((row) => row.status === "CLOSED" && row.netPnlMinor !== null);
  const wins = closed.filter((row) => row.netPnlMinor! > 0n);
  const losses = closed.filter((row) => row.netPnlMinor! < 0n);
  const currencies = new Set(closed.map((row) => row.accountCurrency.toUpperCase()));
  const netPnl = closed.reduce((acc, row) => acc + row.netPnlMinor!, 0n);

  const rRows = closed.filter((row) => row.rMultiple !== null);
  const rated = closed.filter((row) => row.disciplineRating !== null && row.disciplineRating >= 1 && row.disciplineRating <= 10);
  const mistakesInPeriod = mistakes.filter((mistake) => mistake.closeAt !== null && mistake.closeAt >= periodStart && mistake.closeAt <= periodEnd);
  const freq = mistakeFrequencies(mistakesInPeriod).slice(0, 3);

  return {
    periodStart,
    periodEnd,
    closedTrades: closed.length,
    winningTrades: wins.length,
    losingTrades: losses.length,
    netPnlMinor: netPnl,
    currency: currencies.size === 1 ? [...currencies][0]! : null,
    winRatePercent: closed.length > 0 ? ((wins.length / closed.length) * 100).toFixed(1) : null,
    averageRMultiple:
      rRows.length > 0
        ? rRows
            .reduce((acc, row) => acc.plus(new Decimal(row.rMultiple!)), new Decimal(0))
            .div(rRows.length)
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
            .toFixed(2)
        : null,
    topMistakes: freq.map((entry) => ({ label: entry.label, count: entry.count })),
    disciplineAverage:
      rated.length > 0
        ? rated
            .reduce((acc, row) => acc.plus(row.disciplineRating!), new Decimal(0))
            .div(rated.length)
            .toDecimalPlaces(1, Decimal.ROUND_HALF_UP)
            .toFixed(1)
        : null,
    hasData: closed.length > 0 || mistakesInPeriod.length > 0,
  };
}

/** ISO week key (year-week) for weekly review suggestions. */
export function weekKey(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNumber = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dayNumber + 3); // Thursday of this ISO week
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const firstDayNumber = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNumber + 3);
  const week = 1 + Math.round((d.getTime() - firstThursday.getTime()) / (7 * 86_400_000));
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}
