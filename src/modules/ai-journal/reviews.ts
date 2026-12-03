import "server-only";
import { db } from "@/lib/db";
import { loadAnalyticsRows, loadMistakeRows, listReviews, listRules, type TradeFilters } from "@/modules/journal/data";
import { computePerformanceMetrics, breakdownBy, dailyPnlSeries, type AnalyticsTradeRow } from "@/modules/journal/analytics";
import { mistakeFrequencies, reviewPeriodSummary, ruleAdherence, type MistakeRow } from "@/modules/journal/reports";
import { buildAnalysisMessages, SYSTEM_PROMPT_VERSION } from "@/modules/ai-journal/prompt";
import { completeChat, getProviderConfig, type ChatCompletionResult, type AIProviderError } from "@/lib/ai/provider";
import { fromMinorUnits, CURRENCY_DECIMALS } from "@/modules/journal/trade-calculations";

/**
 * AI journal reviews (Phase 08): weekly / monthly / custom-period reports.
 * The deterministic journal data (Section A) is computed by Phase 07
 * engines and stored verbatim; the AI (when configured) writes clearly
 * separated interpretation sections (Section B) over that data only. When
 * no provider is configured, the deterministic report is still produced and
 * saved — never a fabricated AI response.
 */

export interface ReviewJournalData {
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  timezone: string;
  closedTrades: number;
  winningTrades: number;
  losingTrades: number;
  breakEvenTrades: number;
  winRatePercent: string | null;
  netPnl: string | null;
  currency: string | null;
  averageR: string | null;
  profitFactor: string | null;
  maxDrawdown: string | null;
  byInstrument: { label: string; trades: number; net: string }[];
  bySetup: { label: string; trades: number; net: string }[];
  topMistakes: { label: string; count: number }[];
  disciplineAverage: string | null;
  rulesAdherence: { label: string; breaches: number; detail: string }[];
  dailyPnl: { date: string; net: string }[];
  pastReviewsReferenced: { periodType: string; periodStart: string; lessons: string | null }[];
  limitations: string[];
}

export interface ReviewAISections {
  generated: boolean;
  provider: string | null;
  model: string | null;
  systemPromptVersion: string;
  performanceInterpretation: string | null;
  disciplineObservations: string | null;
  improvementPriorities: string | null;
  dataLimitationsAcknowledged: string | null;
}

function boundsFor(periodType: "WEEKLY" | "MONTHLY" | "CUSTOM", startISO: string, endISO?: string): { start: Date; end: Date; label: string } {
  if (periodType === "WEEKLY") {
    const start = new Date(`${startISO}T00:00:00Z`);
    return { start, end: new Date(start.getTime() + 7 * 86_400_000 - 1), label: `Week of ${startISO}` };
  }
  if (periodType === "MONTHLY") {
    const start = new Date(`${startISO.slice(0, 8)}01T00:00:00Z`);
    const end = new Date(Date.UTC(Number(startISO.slice(0, 4)), Number(startISO.slice(5, 7)), 0, 23, 59, 59));
    return { start, end, label: `Month of ${startISO.slice(0, 7)}` };
  }
  if (!endISO) throw new Error("Custom review periods require an end date.");
  return { start: new Date(`${startISO}T00:00:00Z`), end: new Date(`${endISO}T23:59:59Z`), label: `Custom ${startISO} → ${endISO}` };
}

/** Builds the deterministic journal data for the period (Phase 07 engines). */
export async function buildReviewData(userId: string, periodType: "WEEKLY" | "MONTHLY" | "CUSTOM", startISO: string, endISO?: string): Promise<ReviewJournalData> {
  const bounds = boundsFor(periodType, startISO, endISO);
  const filters: TradeFilters = { from: bounds.start, to: bounds.end };
  const rows: AnalyticsTradeRow[] = await loadAnalyticsRows(userId, filters);
  const mistakes: MistakeRow[] = await loadMistakeRows(userId, filters);
  const metrics = computePerformanceMetrics(rows, null);
  const currency = metrics.currency ?? rows.find((row) => row.accountCurrency)?.accountCurrency ?? null;
  const displayCurrency = currency ?? "USD";
  const decimals = CURRENCY_DECIMALS[displayCurrency] ?? 2;
  const fmt = (minor: bigint | null) => (minor === null ? null : `${displayCurrency} ${fromMinorUnits(minor, displayCurrency).toFixed(decimals)}`);

  const summary = reviewPeriodSummary(rows, mistakes, bounds.start, bounds.end);
  const strategyNames = new Map(
    (await db.tradingStrategy.findMany({ where: { userId }, select: { id: true, name: true } })).map((strategy) => [strategy.id, strategy.name]),
  );
  const setupNames = new Map(
    (await db.tradingSetup.findMany({ where: { userId }, select: { id: true, name: true } })).map((setup) => [setup.id, setup.name]),
  );
  const [rules, pastReviews, prefsRow] = await Promise.all([
    listRules(userId),
    listReviews(userId),
    db.journalPreferences.findUnique({ where: { userId }, select: { timezone: true } }),
  ]);

  const numericRules = rules
    .map((rule) => {
      if (rule.ruleType === "MAX_TRADES_PER_DAY") {
        const limit = Number(rule.value);
        if (Number.isFinite(limit) && limit > 0) return { ruleType: rule.ruleType as "MAX_TRADES_PER_DAY", limit };
      }
      if (rule.ruleType === "DAILY_LOSS_LIMIT" && currency) {
        const limit = Number(rule.value);
        if (Number.isFinite(limit) && limit > 0) return { ruleType: rule.ruleType as "DAILY_LOSS_LIMIT", limitMinor: BigInt(Math.round(limit * 100)), currency };
      }
      return null;
    })
    .filter((rule): rule is { ruleType: "MAX_TRADES_PER_DAY"; limit: number } | { ruleType: "DAILY_LOSS_LIMIT"; limitMinor: bigint; currency: string } => rule !== null);

  const timezone = prefsRow?.timezone || "UTC";
  const daily = dailyPnlSeries(rows, timezone);

  const limitations: string[] = [];
  if (metrics.closedTrades === 0) limitations.push("No closed trades in this period — performance metrics are unavailable.");
  if (metrics.closedTrades > 0 && metrics.closedTrades < 5) limitations.push(`Only ${metrics.closedTrades} closed trade(s) — very limited evidence.`);
  if (metrics.mixedCurrency) limitations.push("Multiple account currencies in the period — currency-dependent metrics withheld.");
  if (summary.disciplineAverage === null) limitations.push("No discipline ratings recorded in this period.");
  if (summary.topMistakes.length === 0) limitations.push("No mistakes recorded in this period (absence of records is not proof of absence).");

  return {
    periodLabel: bounds.label,
    periodStart: bounds.start.toISOString(),
    periodEnd: bounds.end.toISOString(),
    timezone,
    closedTrades: summary.closedTrades,
    winningTrades: summary.winningTrades,
    losingTrades: summary.losingTrades,
    breakEvenTrades: metrics.breakEvenTrades,
    winRatePercent: summary.winRatePercent,
    netPnl: fmt(summary.netPnlMinor),
    currency,
    averageR: summary.averageRMultiple,
    profitFactor: metrics.profitFactor.kind === "value" ? metrics.profitFactor.value : null,
    maxDrawdown: metrics.maxDrawdownMinor.kind === "value" ? fmt(BigInt(metrics.maxDrawdownMinor.value)) : null,
    byInstrument: breakdownBy(rows, (row) => ({ key: row.symbol, label: row.symbol })).map((group) => ({
      label: group.label,
      trades: group.trades,
      net: group.currency ? `${group.currency} ${fromMinorUnits(group.netPnlMinor, group.currency).toFixed(CURRENCY_DECIMALS[group.currency] ?? 2)}` : "mixed",
    })),
    bySetup: breakdownBy(rows, (row) => (row.setupId ? { key: row.setupId, label: setupNames.get(row.setupId) ?? "Unknown" } : null)).map((group) => ({
      label: group.label,
      trades: group.trades,
      net: group.currency ? `${group.currency} ${fromMinorUnits(group.netPnlMinor, group.currency).toFixed(CURRENCY_DECIMALS[group.currency] ?? 2)}` : "mixed",
    })),
    topMistakes: summary.topMistakes,
    disciplineAverage: summary.disciplineAverage,
    rulesAdherence: ruleAdherence(numericRules, rows, timezone).map((check) => ({ label: check.label, breaches: check.breaches, detail: check.detail })),
    dailyPnl: daily.map((point) => ({ date: point.date, net: point.currency ? `${point.currency} ${fromMinorUnits(point.netPnlMinor, point.currency).toFixed(CURRENCY_DECIMALS[point.currency] ?? 2)}` : "mixed" })),
    pastReviewsReferenced: pastReviews
      .filter((review) => review.periodEnd >= bounds.start && review.periodStart <= bounds.end)
      .slice(0, 3)
      .map((review) => ({ periodType: review.periodType, periodStart: review.periodStart.toISOString().slice(0, 10), lessons: review.lessonsLearned })),
    limitations,
  };
}

/** AI interpretation over the deterministic data (clearly separated). */
export async function generateReviewAISections(
  userId: string,
  data: ReviewJournalData,
): Promise<{ sections: ReviewAISections; usage: { provider: string; model: string; inputTokens: number | null; outputTokens: number | null } | null; error: string | null }> {
  const base: ReviewAISections = {
    generated: false,
    provider: null,
    model: null,
    systemPromptVersion: SYSTEM_PROMPT_VERSION,
    performanceInterpretation: null,
    disciplineObservations: null,
    improvementPriorities: null,
    dataLimitationsAcknowledged: null,
  };
  const outcome = await completeChat(
    buildAnalysisMessages(
      data,
      "Write the four interpretation sections for this review: (1) performanceInterpretation — what the recorded numbers suggest about the period, facts vs interpretation clearly separated; (2) disciplineObservations — supportive, non-judgmental observations from recorded mistakes/ratings/rules; (3) improvementPriorities — 2-4 specific, measurable, educational actions for the next period; (4) dataLimitationsAcknowledged — the limitations above restated in your own words. Respond as compact JSON with exactly those four string keys.",
    ),
  );
  if (!outcome.ok) {
    return { sections: base, usage: null, error: outcome.message };
  }
  const sections = parseReviewSections(outcome.content);
  return {
    sections: {
      generated: true,
      provider: outcome.provider,
      model: outcome.model,
      systemPromptVersion: SYSTEM_PROMPT_VERSION,
      ...sections,
    },
    usage: { provider: outcome.provider, model: outcome.model, inputTokens: outcome.inputTokens, outputTokens: outcome.outputTokens },
    error: null,
  };
}

/** Parses and validates the model's JSON answer (fails closed, never partially). */
export function parseReviewSections(content: string): {
  performanceInterpretation: string | null;
  disciplineObservations: string | null;
  improvementPriorities: string | null;
  dataLimitationsAcknowledged: string | null;
} {
  const jsonMatch = content.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    return { performanceInterpretation: null, disciplineObservations: null, improvementPriorities: null, dataLimitationsAcknowledged: null };
  }
  try {
    const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
    const pick = (key: string): string | null => {
      const value = parsed[key];
      return typeof value === "string" && value.trim().length > 0 ? value.slice(0, 4000) : null;
    };
    return {
      performanceInterpretation: pick("performanceInterpretation"),
      disciplineObservations: pick("disciplineObservations"),
      improvementPriorities: pick("improvementPriorities"),
      dataLimitationsAcknowledged: pick("dataLimitationsAcknowledged"),
    };
  } catch {
    return { performanceInterpretation: null, disciplineObservations: null, improvementPriorities: null, dataLimitationsAcknowledged: null };
  }
}

export type { ChatCompletionResult, AIProviderError };
export { getProviderConfig };
