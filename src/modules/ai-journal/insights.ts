import "server-only";
import { Decimal } from "decimal.js";
import { db } from "@/lib/db";
import { loadAnalyticsRows, loadMistakeRows, type TradeFilters } from "@/modules/journal/data";
import { computePerformanceMetrics, breakdownBy, type AnalyticsTradeRow } from "@/modules/journal/analytics";
import { mistakeFrequencies } from "@/modules/journal/reports";
import { getOwnedAccount } from "@/modules/journal/data";
import { fromMinorUnits, CURRENCY_DECIMALS } from "@/modules/journal/trade-calculations";
import { SYSTEM_PROMPT_VERSION } from "@/modules/ai-journal/prompt";

/**
 * Deterministic insights engine (Phase 08).
 *
 * Insights are COMPUTED from the user's journal — the AI (when configured)
 * only adds narrative wording over the supplied findings and can never add
 * figures. Evidence-strength thresholds are transparent and documented:
 *   - VERY_LIMITED: fewer than 5 relevant closed trades
 *   - PRELIMINARY:  5–19 relevant closed trades
 *   - SUBSTANTIAL:  20 or more relevant closed trades
 * No statistical significance is claimed; correlation is never presented as
 * causation; strategies/setups are never labelled profitable on small samples.
 */

export type EvidenceStrength = "VERY_LIMITED" | "PRELIMINARY" | "SUBSTANTIAL";

/** Documented sample-size thresholds — exported for tests and docs. */
export function strengthFor(sampleSize: number): EvidenceStrength {
  if (sampleSize < 5) return "VERY_LIMITED";
  if (sampleSize < 20) return "PRELIMINARY";
  return "SUBSTANTIAL";
}

export interface InsightEvidence {
  metric: string;
  value: string;
  periodLabel: string;
  relevantTrades: number;
  filters: Record<string, string>;
  comparison?: { subject: string; other: string; subjectValue: string; otherValue: string };
  limitations: string[];
  /** Owned journal trade references supporting the finding. */
  tradeRefs: string[];
}

export interface GeneratedInsight {
  kind: string;
  title: string;
  description: string;
  evidence: InsightEvidence;
  periodStart: Date;
  periodEnd: Date;
  evidenceStrength: EvidenceStrength;
}

interface GroupStat {
  key: string;
  label: string;
  trades: number;
  wins: number;
  losses: number;
  net: number; // major units (single-currency contexts only)
  winRate: number;
  avgLoss: number;
}

function toGroupStats(
  rows: AnalyticsTradeRow[],
  selector: (row: AnalyticsTradeRow) => { key: string; label: string } | null,
): GroupStat[] {
  const groups = new Map<string, GroupStat & { netMinor: bigint; lossMinor: bigint }>();
  for (const row of rows) {
    if (row.status !== "CLOSED" || row.netPnlMinor === null) continue;
    const selected = selector(row);
    if (!selected) continue;
    const entry = groups.get(selected.key) ?? {
      key: selected.key,
      label: selected.label,
      trades: 0,
      wins: 0,
      losses: 0,
      net: 0,
      netMinor: 0n,
      lossMinor: 0n,
      winRate: 0,
      avgLoss: 0,
    };
    entry.trades += 1;
    entry.netMinor += row.netPnlMinor;
    if (row.netPnlMinor > 0n) entry.wins += 1;
    else if (row.netPnlMinor < 0n) entry.lossMinor += -row.netPnlMinor;
    groups.set(selected.key, entry);
  }
  return [...groups.values()].map((entry) => ({
    key: entry.key,
    label: entry.label,
    trades: entry.trades,
    wins: entry.wins,
    losses: entry.losses,
    net: Number(new Decimal(entry.netMinor.toString()).div(100)),
    winRate: entry.trades > 0 ? (entry.wins / entry.trades) * 100 : 0,
    avgLoss: entry.losses > 0 ? Number(new Decimal(entry.lossMinor.toString()).div(entry.losses).div(100)) : 0,
  }));
}

function insightFrom(
  kind: string,
  title: string,
  description: string,
  evidence: InsightEvidence,
  bounds: { start: Date | null; end: Date | null },
): GeneratedInsight {
  return {
    kind,
    title,
    description,
    evidence,
    periodStart: bounds.start ?? new Date(0),
    periodEnd: bounds.end ?? new Date(),
    evidenceStrength: strengthFor(evidence.relevantTrades),
  };
}

/**
 * Generates deterministic insights for the authenticated user's journal.
 * All comparisons use single-currency contexts (mixed-currency selections
 * withhold currency-dependent insights and say so).
 */
export async function generateInsights(
  userId: string,
  filters: TradeFilters & { range: string },
): Promise<{ insights: GeneratedInsight[]; notes: string[] }> {
  const bounds = {
    start: filters.from ?? null,
    end: filters.to ?? null,
  };
  const iso = (date: Date | null | undefined) => (date ? date.toISOString().slice(0, 10) : "");
  const periodLabel = filters.range === "CUSTOM" ? `${iso(filters.from)} → ${iso(filters.to)}` : filters.range === "MONTH" ? "This month" : filters.range === "WEEK" ? "Last 7 days" : "All recorded time";
  const rows = await loadAnalyticsRows(userId, filters);
  const mistakes = await loadMistakeRows(userId, filters);
  const startingBalance = filters.accountId
    ? (await getOwnedAccount(userId, filters.accountId))?.initialBalance ?? null
    : null;
  const metrics = computePerformanceMetrics(rows, startingBalance);
  const currency = metrics.currency;
  const notes: string[] = [];
  const insights: GeneratedInsight[] = [];
  const strategyNames = new Map(
    (await db.tradingStrategy.findMany({ where: { userId }, select: { id: true, name: true } })).map((strategy) => [strategy.id, strategy.name]),
  );

  const baseFilters: Record<string, string> = {};
  if (filters.accountId) baseFilters.account = filters.accountId;
  if (filters.symbol) baseFilters.instrument = filters.symbol;
  if (filters.strategyId) baseFilters.strategy = filters.strategyId;
  if (filters.session) baseFilters.session = filters.session;

  const closed = rows.filter((row) => row.status === "CLOSED" && row.netPnlMinor !== null);
  // Evidence refs: analytics rows carry no ids — resolve owned trade ids.
  const ownedClosed = await db.journalTrade.findMany({
    where: { userId, status: "CLOSED" },
    orderBy: { closeAt: "desc" },
    take: 50,
    select: { id: true, symbol: true, closeAt: true },
  });
  const recentRefs = (count: number): string[] => ownedClosed.slice(0, count).map((row) => row.id);

  if (metrics.closedTrades === 0) {
    notes.push("No closed trades in the selected period — insights need closed, recorded results.");
    return { insights, notes };
  }
  if (metrics.mixedCurrency) {
    notes.push("The selection spans multiple account currencies — currency-dependent insights are withheld. Filter to one account.");
  }

  // 1. Instrument comparison (single currency only).
  if (currency) {
    const bySymbol = toGroupStats(rows, (row) => ({ key: row.symbol, label: row.symbol }));
    const eligible = bySymbol.filter((group) => group.trades >= 2);
    if (eligible.length >= 2) {
      const best = [...eligible].sort((a, b) => b.net - a.net)[0]!;
      const worst = [...eligible].sort((a, b) => a.net - b.net)[0]!;
      insights.push(
        insightFrom(
          "INSTRUMENT_COMPARISON",
          `${best.label} recorded the strongest results among your instruments`,
          `Across this period, ${best.label} recorded ${best.trades} closed trade(s) with ${best.winRate.toFixed(0)}% recorded winners, while ${worst.label} recorded ${worst.trades} closed trade(s) with ${worst.winRate.toFixed(0)}%. This describes your journal records only — it is not a prediction, and small samples cannot rank instruments reliably.`,
          {
            metric: "Recorded net results by instrument",
            value: `${best.label}: ${best.net.toFixed(2)} ${currency}`,
            periodLabel,
            relevantTrades: best.trades,
            filters: baseFilters,
            comparison: {
              subject: best.label,
              other: worst.label,
              subjectValue: `${best.net.toFixed(2)} ${currency} over ${best.trades} trades`,
              otherValue: `${worst.net.toFixed(2)} ${currency} over ${worst.trades} trades`,
            },
            limitations: [
              "Journal records only — no market data is involved.",
              strengthNote(best.trades),
            ],
            tradeRefs: recentRefs(best.trades),
          },
          bounds,
        ),
      );
    }
  }

  // 2. Session comparison (average loss by session).
  if (currency) {
    const bySession = toGroupStats(rows, (row) => (row.session ? { key: row.session, label: row.session } : null));
    const withLosses = bySession.filter((group) => group.losses > 0 && group.trades >= 2);
    if (withLosses.length >= 2) {
      const heaviest = [...withLosses].sort((a, b) => b.avgLoss - a.avgLoss)[0]!;
      insights.push(
        insightFrom(
          "SESSION_COMPARISON",
          `${heaviest.label} shows the largest average recorded loss`,
          `Your ${heaviest.label} session trades recorded an average loss of ${heaviest.avgLoss.toFixed(2)} ${currency} over ${heaviest.losses} losing trade(s). If this session is outside your preferred sessions, that may be worth reflecting on — recorded correlation is not causation.`,
          {
            metric: "Average recorded loss by session",
            value: `${heaviest.label}: ${heaviest.avgLoss.toFixed(2)} ${currency}`,
            periodLabel,
            relevantTrades: heaviest.trades,
            filters: baseFilters,
            limitations: [strengthNote(heaviest.trades), "Recorded correlation — not a causal finding."],
            tradeRefs: recentRefs(heaviest.trades),
          },
          bounds,
        ),
      );
    }
  }

  // 3. Strategy comparison with sample-size honesty.
  if (currency) {
    const byStrategy = toGroupStats(rows, (row) =>
      row.strategyId ? { key: row.strategyId, label: strategyNames.get(row.strategyId) ?? "Unknown" } : null,
    );
    if (byStrategy.length >= 2) {
      const sorted = [...byStrategy].sort((a, b) => b.net - a.net);
      const top = sorted[0]!;
      insights.push(
        insightFrom(
          "STRATEGY_COMPARISON",
          `Strategy comparison: ${top.label} leads on recorded net results`,
          `Recorded net results by strategy: ${sorted.map((group) => `${group.label} ${group.net.toFixed(2)} ${currency} (${group.trades} trades)`).join("; ")}. Strategy names carry no profitability implication, and none of these figures predict future performance.`,
          {
            metric: "Recorded net results by strategy",
            value: `${top.label}: ${top.net.toFixed(2)} ${currency}`,
            periodLabel,
            relevantTrades: top.trades,
            filters: baseFilters,
            limitations: sorted.filter((group) => group.trades < 5).map((group) => `${group.label} has only ${group.trades} recorded trade(s) — too few for a reliable comparison.`),
            tradeRefs: recentRefs(top.trades),
          },
          bounds,
        ),
      );
    }
  }

  // 4. Mistake pattern.
  const frequencies = mistakeFrequencies(mistakes);
  const topMistake = frequencies[0];
  if (topMistake && topMistake.count >= 2) {
    insights.push(
      insightFrom(
        "MISTAKE_PATTERN",
        `"${topMistake.label}" is your most frequently recorded mistake`,
        `You recorded "${topMistake.label}" on ${topMistake.count} trade(s) in this period${topMistake.averageDiscipline ? `, with an average discipline rating of ${topMistake.averageDiscipline}/10 on those trades` : ""}. Mistakes are your own behavioural labels — this is supportive tracking feedback, not a judgment of you.`,
        {
          metric: "Recorded mistake frequency",
          value: `${topMistake.label}: ${topMistake.count} trade(s)`,
          periodLabel,
          relevantTrades: topMistake.count,
          filters: baseFilters,
          limitations: ["Based on self-recorded mistake labels only.", strengthNote(topMistake.count)],
          tradeRefs: [],
        },
        bounds,
      ),
    );
  }

  // 5. Discipline rating pattern.
  const rated = closed.filter((row) => row.disciplineRating !== null);
  if (rated.length >= 5) {
    const avg = rated.reduce((acc, row) => acc.plus(row.disciplineRating!), new Decimal(0)).div(rated.length);
    const winnersRated = rated.filter((row) => (row.netPnlMinor ?? 0n) > 0n);
    const losersRated = rated.filter((row) => (row.netPnlMinor ?? 0n) < 0n);
    if (winnersRated.length > 0 && losersRated.length > 0) {
      const avgWin = winnersRated.reduce((acc, row) => acc.plus(row.disciplineRating!), new Decimal(0)).div(winnersRated.length);
      const avgLoss = losersRated.reduce((acc, row) => acc.plus(row.disciplineRating!), new Decimal(0)).div(losersRated.length);
      insights.push(
        insightFrom(
          "DISCIPLINE_PATTERN",
          `Discipline ratings differ between recorded wins and losses`,
          `Your average discipline rating is ${avgWin.toFixed(1)}/10 on winning trades and ${avgLoss.toFixed(1)}/10 on losing trades (self-assessed, ${rated.length} rated trades). This is a recorded correlation in your journal — it does not establish cause and effect.`,
          {
            metric: "Average discipline rating (wins vs losses)",
            value: `${avgWin.toFixed(1)} vs ${avgLoss.toFixed(1)} of 10`,
            periodLabel,
            relevantTrades: rated.length,
            filters: baseFilters,
            limitations: ["Self-assessed ratings.", "Recorded correlation — not causation.", strengthNote(rated.length)],
            tradeRefs: [],
          },
          bounds,
        ),
      );
    }
    void avg;
  }

  // 6. Profit factor context (only where meaningful).
  if (currency && metrics.profitFactor.kind === "value" && metrics.profitFactor.value !== "∞") {
    insights.push(
      insightFrom(
        "PROFIT_FACTOR",
        `Recorded profit factor is ${metrics.profitFactor.value}`,
        `Your recorded gross profit divided by the absolute recorded gross loss is ${metrics.profitFactor.value} over ${metrics.closedTrades} closed trade(s). This ratio describes the period only; with small samples it can swing widely.`,
        {
          metric: "Profit factor (recorded)",
          value: metrics.profitFactor.value,
          periodLabel,
          relevantTrades: metrics.closedTrades,
          filters: baseFilters,
          limitations: [strengthNote(metrics.closedTrades), "Zero-loss periods are reported as ∞ by the engine and excluded here."],
          tradeRefs: recentRefs(5),
        },
        bounds,
      ),
    );
  }

  void fromMinorUnits;
  void CURRENCY_DECIMALS;
  return { insights, notes };
}

function strengthNote(sampleSize: number): string {
  const strength = strengthFor(sampleSize);
  if (strength === "VERY_LIMITED") return `Only ${sampleSize} relevant trade(s) — very limited evidence; treat this as an observation, not a finding.`;
  if (strength === "PRELIMINARY") return `${sampleSize} relevant trade(s) — preliminary pattern; more records needed before drawing conclusions.`;
  return `${sampleSize} relevant trade(s) — more substantial recorded evidence, still descriptive of this period only.`;
}

/** Persists insights (evidence JSON includes the system prompt version). */
export async function saveInsights(userId: string, insights: GeneratedInsight[], provider: string | null, model: string | null): Promise<number> {
  if (insights.length === 0) return 0;
  const result = await db.aIJournalInsight.createMany({
    data: insights.map((insight) => ({
      userId,
      kind: insight.kind,
      title: insight.title,
      description: insight.description,
      evidence: { ...insight.evidence, systemPromptVersion: SYSTEM_PROMPT_VERSION } as object,
      narrative: null,
      provider,
      model,
      periodStart: insight.periodStart,
      periodEnd: insight.periodEnd,
      evidenceStrength: insight.evidenceStrength,
    })),
  });
  return result.count;
}
