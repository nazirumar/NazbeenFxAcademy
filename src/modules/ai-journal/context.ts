import "server-only";
import { z } from "zod";
import { loadAnalyticsRows, loadMistakeRows, listRules, getOwnedAccount, type TradeFilters } from "@/modules/journal/data";
import { computePerformanceMetrics, breakdownBy, dailyPnlSeries, type AnalyticsTradeRow, type MetricValue } from "@/modules/journal/analytics";
import { mistakeFrequencies, reviewPeriodSummary, disciplineTrend } from "@/modules/journal/reports";
import { listReviews } from "@/modules/journal/data";
import { getPreferences } from "@/modules/journal/actions";
import { fromMinorUnits, CURRENCY_DECIMALS } from "@/modules/journal/trade-calculations";
import { db } from "@/lib/db";
import { serializeForModel } from "@/modules/ai-journal/prompt";

/**
 * Journal context service (Phase 08) — builds a compact, structured,
 * evidence-first analysis context from the user's OWN journal using the
 * Phase 07 deterministic engines. The LLM interprets these metrics; it
 * never recalculates or invents them. Identity ALWAYS comes from the
 * authenticated server session — a user id from the browser is never
 * trusted. Data minimization: notes are included only when the question
 * needs them, and no account names/brokers/payment data ever leave.
 */

export const journalContextFilterSchema = z.object({
  range: z.enum(["ALL", "TODAY", "WEEK", "MONTH", "CUSTOM"]).default("ALL"),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  accountId: z.string().max(40).optional(),
  symbol: z.string().trim().max(16).optional(),
  strategyId: z.string().max(40).optional(),
  setupId: z.string().max(40).optional(),
  session: z.string().max(24).optional(),
  timeframe: z.string().max(12).optional(),
  /** Include trade notes/emotions (needed for reflection questions). */
  includeNotes: z.boolean().default(false),
  /** Max recent trades referenced in evidence (kept small on purpose). */
  recentTradeLimit: z.number().int().min(1).max(20).default(10),
});
/** Input type (defaults applied by zod inside buildJournalContext). */
export type JournalContextFilters = z.input<typeof journalContextFilterSchema>;

export interface EvidenceRef {
  tradeId: string;
  symbol: string;
  direction: string;
  netPnlMinor: bigint | null;
  accountCurrency: string;
  closeAt: string | null;
  noteExcerpt: string | null;
}

export interface JournalContext {
  periodLabel: string;
  periodStart: string | null;
  periodEnd: string | null;
  filters: Record<string, string>;
  timezone: string;
  metrics: {
    totalTrades: number;
    closedTrades: number;
    openTrades: number;
    cancelledTrades: number;
    winningTrades: number;
    losingTrades: number;
    breakEvenTrades: number;
    winRatePercent: string;
    netPnl: string;
    currency: string | null;
    mixedCurrency: boolean;
    profitFactor: string;
    grossProfit: string | null;
    grossLoss: string | null;
    averageWin: string | null;
    averageLoss: string | null;
    averageR: string | null;
    expectancy: string | null;
    maxDrawdown: string | null;
    maxDrawdownPercent: string | null;
    averagePlannedRisk: string | null;
    averageRealizedRisk: string | null;
  };
  byInstrument: { key: string; trades: number; wins: number; losses: number; net: string }[];
  bySession: { key: string; trades: number; wins: number; losses: number; net: string }[];
  byStrategy: { key: string; label: string; trades: number; wins: number; losses: number; net: string }[];
  bySetup: { key: string; label: string; trades: number; wins: number; losses: number; net: string }[];
  mistakes: { label: string; count: number; averageDiscipline: string | null }[];
  disciplineTrend: { month: string; averageRating: string | null; trades: number }[];
  rules: { ruleType: string; value: string }[];
  pastReviews: { periodType: string; periodStart: string; periodEnd: string; tradesReviewed: number; lessons: string | null }[];
  recentTrades: EvidenceRef[];
  limitations: string[];
}

function metricToPlain(metric: MetricValue): string {
  return metric.kind === "value" ? metric.value : "NOT_ENOUGH_DATA";
}

function rangeBounds(range: JournalContextFilters["range"], from?: string, to?: string): { start: Date | null; end: Date | null; label: string } {
  const now = new Date();
  if (range === "CUSTOM" && from && to) {
    return { start: new Date(`${from}T00:00:00Z`), end: new Date(`${to}T23:59:59Z`), label: `Custom ${from} → ${to}` };
  }
  if (range === "TODAY") return { start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())), end: now, label: "Today" };
  if (range === "WEEK") return { start: new Date(now.getTime() - 7 * 86_400_000), end: now, label: "Last 7 days" };
  if (range === "MONTH") return { start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)), end: now, label: "This month" };
  return { start: null, end: null, label: "All recorded time" };
}

/** Builds the analysis context for the authenticated user's journal. */
export async function buildJournalContext(userId: string, rawFilters: JournalContextFilters): Promise<JournalContext> {
  const filters = journalContextFilterSchema.parse(rawFilters);
  const preferences = await getPreferences(userId);
  const timezone = preferences.timezone || "UTC";

  // Account filter ownership check (a foreign accountId simply filters to nothing).
  if (filters.accountId) {
    const account = await getOwnedAccount(userId, filters.accountId);
    if (!account) filters.accountId = undefined;
  }

  const bounds = rangeBounds(filters.range, filters.from, filters.to);
  const queryFilters: TradeFilters = {
    from: bounds.start ?? undefined,
    to: bounds.end ?? undefined,
    accountId: filters.accountId,
    symbol: filters.symbol,
    strategyId: filters.strategyId,
    setupId: filters.setupId,
    session: filters.session,
    timeframe: filters.timeframe,
  };

  const rows: AnalyticsTradeRow[] = await loadAnalyticsRows(userId, queryFilters);
  const mistakes = await loadMistakeRows(userId, queryFilters);
  const startingBalance = filters.accountId
    ? (await getOwnedAccount(userId, filters.accountId))?.initialBalance ?? null
    : null;
  const metrics = computePerformanceMetrics(rows, startingBalance);
  const currency = metrics.currency ?? rows.find((row) => row.accountCurrency)?.accountCurrency ?? null;
  const displayCurrency = currency ?? "USD";
  const fmtMinor = (minor: bigint | null): string | null =>
    minor === null ? null : `${displayCurrency} ${fromMinorUnits(minor, displayCurrency).toFixed(CURRENCY_DECIMALS[displayCurrency] ?? 2)}`;

  const strategyRows = await db.tradingStrategy.findMany({
    where: { userId },
    select: { id: true, name: true },
  });
  const setupRows = await db.tradingSetup.findMany({
    where: { userId },
    select: { id: true, name: true },
  });
  const strategyNames = new Map(strategyRows.map((strategy) => [strategy.id, strategy.name]));
  const setupNames = new Map(setupRows.map((setup) => [setup.id, setup.name]));

  const breakdownToPlain = (groups: { key: string; label: string; trades: number; wins: number; losses: number; netPnlMinor: bigint }[]) =>
    groups.map((group) => ({
      key: group.key,
      label: group.label,
      trades: group.trades,
      wins: group.wins,
      losses: group.losses,
      net: fmtMinor(group.netPnlMinor) ?? "mixed-currency",
    }));

  const [rules, reviews] = await Promise.all([listRules(userId), listReviews(userId)]);

  // Recent closed trades as evidence references (owned ids — safe to link).
  const recentOwned = await db.journalTrade.findMany({
    where: {
      userId,
      status: "CLOSED",
      closeAt: bounds.start || bounds.end ? { gte: bounds.start ?? new Date(0), lte: bounds.end ?? new Date("2999-12-31") } : undefined,
      ...(filters.accountId ? { accountId: filters.accountId } : {}),
      ...(filters.symbol ? { symbol: { contains: filters.symbol.toUpperCase() } } : {}),
      ...(filters.strategyId ? { strategyId: filters.strategyId } : {}),
      ...(filters.setupId ? { setupId: filters.setupId } : {}),
      ...(filters.session ? { session: filters.session } : {}),
    },
    orderBy: { closeAt: "desc" },
    take: filters.recentTradeLimit,
    select: {
      id: true, symbol: true, direction: true, netPnlMinor: true, accountCurrency: true, closeAt: true,
      entryReasoning: true, exitReasoning: true, lessonsLearned: true, emotionsBefore: true, emotionsDuring: true, emotionsAfter: true,
    },
  });
  const evidenceRefs: EvidenceRef[] = recentOwned.map((trade: (typeof recentOwned)[number]) => ({
    tradeId: trade.id,
    symbol: trade.symbol,
    direction: trade.direction,
    netPnlMinor: trade.netPnlMinor,
    accountCurrency: trade.accountCurrency,
    closeAt: trade.closeAt?.toISOString() ?? null,
    noteExcerpt: filters.includeNotes
      ? (trade.entryReasoning ?? trade.exitReasoning ?? trade.lessonsLearned ?? trade.emotionsBefore ?? null)?.slice(0, 200) ?? null
      : null,
  }));

  const limitations: string[] = [];
  if (metrics.closedTrades === 0) limitations.push("No closed trades in the selected period — performance metrics are unavailable.");
  if (metrics.mixedCurrency) limitations.push("The selection spans multiple account currencies — currency-dependent metrics are withheld.");
  if (metrics.maxDrawdownMinor.kind === "no-data") limitations.push("Maximum drawdown is unavailable without a starting balance.");
  if (metrics.closedTrades > 0 && metrics.closedTrades < 20) limitations.push(`Only ${metrics.closedTrades} closed trade(s) — small sample; treat all rates as preliminary.`);
  if (!filters.includeNotes) limitations.push("Trade notes were not included in this analysis context.");

  return {
    periodLabel: bounds.label,
    periodStart: bounds.start?.toISOString() ?? null,
    periodEnd: bounds.end?.toISOString() ?? null,
    filters: Object.fromEntries(Object.entries(filters).filter(([key, value]) => value !== undefined && key !== "includeNotes" && key !== "recentTradeLimit")) as Record<string, string>,
    timezone,
    metrics: {
      totalTrades: metrics.totalTrades,
      closedTrades: metrics.closedTrades,
      openTrades: metrics.openTrades,
      cancelledTrades: metrics.cancelledTrades,
      winningTrades: metrics.winningTrades,
      losingTrades: metrics.losingTrades,
      breakEvenTrades: metrics.breakEvenTrades,
      winRatePercent: metricToPlain(metrics.winRatePercent),
      netPnl: metricToPlain(metrics.netPnlMinor),
      currency,
      mixedCurrency: metrics.mixedCurrency,
      profitFactor: metricToPlain(metrics.profitFactor),
      grossProfit: metrics.grossProfitMinor.kind === "value" ? fmtMinor(BigInt(metrics.grossProfitMinor.value)) : null,
      grossLoss: metrics.grossLossMinor.kind === "value" ? fmtMinor(BigInt(metrics.grossLossMinor.value)) : null,
      averageWin: metrics.averageWinMinor.kind === "value" ? fmtMinor(BigInt(metrics.averageWinMinor.value)) : null,
      averageLoss: metrics.averageLossMinor.kind === "value" ? fmtMinor(BigInt(metrics.averageLossMinor.value)) : null,
      averageR: metricToPlain(metrics.averageRMultiple),
      expectancy: metrics.expectancyMinor.kind === "value" ? fmtMinor(BigInt(metrics.expectancyMinor.value)) : null,
      maxDrawdown: metrics.maxDrawdownMinor.kind === "value" ? fmtMinor(BigInt(metrics.maxDrawdownMinor.value)) : null,
      maxDrawdownPercent: metricToPlain(metrics.maxDrawdownPercent),
      averagePlannedRisk: metrics.averagePlannedRiskMinor.kind === "value" ? fmtMinor(BigInt(metrics.averagePlannedRiskMinor.value)) : null,
      averageRealizedRisk: metrics.averageRealizedRiskMinor.kind === "value" ? fmtMinor(BigInt(metrics.averageRealizedRiskMinor.value)) : null,
    },
    byInstrument: breakdownToPlain(breakdownBy(rows, (row) => ({ key: row.symbol, label: row.symbol }))),
    bySession: breakdownToPlain(breakdownBy(rows, (row) => (row.session ? { key: row.session, label: row.session } : null))),
    byStrategy: breakdownToPlain(breakdownBy(rows, (row) => (row.strategyId ? { key: row.strategyId, label: strategyNames.get(row.strategyId) ?? "Unknown" } : null))),
    bySetup: breakdownToPlain(breakdownBy(rows, (row) => (row.setupId ? { key: row.setupId, label: setupNames.get(row.setupId) ?? "Unknown" } : null))),
    mistakes: mistakeFrequencies(mistakes).slice(0, 8),
    disciplineTrend: disciplineTrend(rows, new Map()).slice(0, 6).map((point) => ({ month: point.month, averageRating: point.averageRating, trades: point.trades })),
    rules: rules.map((rule) => ({ ruleType: rule.ruleType, value: rule.value })),
    pastReviews: reviews.slice(0, 6).map((review) => ({
      periodType: review.periodType,
      periodStart: review.periodStart.toISOString().slice(0, 10),
      periodEnd: review.periodEnd.toISOString().slice(0, 10),
      tradesReviewed: review.tradesReviewed,
      lessons: review.lessonsLearned,
    })),
    recentTrades: evidenceRefs,
    limitations,
  };
}

/** Serializes the context for the model (compact JSON, BigInt-safe). */
export function serializeContext(context: JournalContext): string {
  return serializeForModel(context);
}

// Re-export for review pages (period summaries from Phase 07 engines).
export { reviewPeriodSummary, dailyPnlSeries };
