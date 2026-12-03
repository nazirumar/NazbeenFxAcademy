import Link from "next/link";
import { Scale, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { AiJournalNav } from "@/components/ai-journal/ai-nav";
import { AiJournalGate } from "@/components/ai-journal/entitlement-gate";
import { SafeMarkdown } from "@/components/ai-journal/safe-markdown";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canAccessAiJournal } from "@/modules/journal/access";
import { getProviderStatus, completeChat } from "@/lib/ai/provider";
import { buildAnalysisMessages } from "@/modules/ai-journal/prompt";
import { db } from "@/lib/db";
import { loadAnalyticsRows } from "@/modules/journal/data";
import { computePerformanceMetrics, breakdownBy, winLossDistribution, type AnalyticsTradeRow } from "@/modules/journal/analytics";
import { strengthFor } from "@/modules/ai-journal/insights";
import { fromMinorUnits, CURRENCY_DECIMALS } from "@/modules/journal/trade-calculations";

/**
 * Strategy comparison — deterministic table from actual journal records with
 * sample-size flags, plus optional AI explanation of the differences (never
 * risk-increasing advice, never profit guarantees).
 */
export default async function AiStrategiesPage() {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/strategies");
  if (!(await canAccessAiJournal(user))) {
    return <AiJournalGate crumb="Strategies" />;
  }
  const provider = getProviderStatus();
  const rows: AnalyticsTradeRow[] = await loadAnalyticsRows(user.id, {});
  const strategyNames = new Map(
    (await db.tradingStrategy.findMany({ where: { userId: user.id }, select: { id: true, name: true } })).map((strategy) => [strategy.id, strategy.name]),
  );
  const setupNames = new Map(
    (await db.tradingSetup.findMany({ where: { userId: user.id }, select: { id: true, name: true } })).map((setup) => [setup.id, setup.name]),
  );

  const metrics = computePerformanceMetrics(rows, null);
  const currency = metrics.currency ?? "USD";
  const decimals = CURRENCY_DECIMALS[currency] ?? 2;
  const fmt = (minor: bigint | null) => (minor === null ? null : `${currency} ${fromMinorUnits(minor, currency).toFixed(decimals)}`);

  const byStrategy = breakdownBy(rows, (row) =>
    row.strategyId ? { key: row.strategyId, label: strategyNames.get(row.strategyId) ?? "Unknown" } : null,
  );
  const bySetup = breakdownBy(rows, (row) =>
    row.setupId ? { key: row.setupId, label: setupNames.get(row.setupId) ?? "Unknown" } : null,
  );
  const winLoss = winLossDistribution(rows);

  // Optional AI explanation over the deterministic comparison.
  let explanation: string | null = null;
  let explanationProvider: string | null = null;
  if (provider.configured && byStrategy.length >= 2) {
    const outcome = await completeChat(
      buildAnalysisMessages(
        {
          byStrategy: byStrategy.map((group) => ({ label: group.label, trades: group.trades, wins: group.wins, losses: group.losses, net: fmt(group.netPnlMinor) })),
          evidenceStrength: strengthFor(byStrategy[0]?.trades ?? 0),
        },
        "Explain in 4-6 sentences what the RECORDED differences between these strategies could mean for the student's learning. Respect the sample-size label; do not recommend increasing risk; never promise future performance.",
      ),
    );
    if (outcome.ok) {
      explanation = outcome.content.slice(0, 3000);
      explanationProvider = `${outcome.provider}/${outcome.model}`;
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Strategy analysis"
        description="Comparisons computed from your journal records only — setup classifications (Liquidity Sweep, MSS, FVG, Order Block, Breaker Block, Premium/Discount, Displacement, BOS, CRT…) are student-recorded labels the platform never verified from a chart."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Journal", href: "/dashboard/ai-journal" }, { label: "Strategies" }]}
      />
      <AiJournalNav />

      {metrics.closedTrades === 0 ? (
        <EmptyState
          icon={Scale}
          title="No closed trades to compare yet"
          description="Record trades with strategies and setups, close them, and this page builds the comparison from your actual results."
          action={<Button asChild><Link href="/dashboard/journal/trades/new">Record a trade</Link></Button>}
        />
      ) : (
        <>
          <Card>
            <CardContent className="p-6">
              <h2 className="text-sm font-semibold text-foreground">By strategy</h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <th className="py-2 pr-4 font-medium">Strategy</th>
                      <th className="py-2 pr-4 font-medium">Trades</th>
                      <th className="py-2 pr-4 font-medium">Win rate</th>
                      <th className="py-2 pr-4 font-medium">Net P&L</th>
                      <th className="py-2 pr-4 font-medium">Evidence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byStrategy.map((group) => {
                      const strength = strengthFor(group.trades);
                      const winRate = group.trades > 0 ? ((group.wins / group.trades) * 100).toFixed(0) : "0";
                      return (
                        <tr key={group.key} className="border-b border-border/60 last:border-b-0">
                          <td className="py-2 pr-4 text-foreground">{group.label}</td>
                          <td className="py-2 pr-4 tabular-nums text-muted-foreground">{group.trades}</td>
                          <td className="py-2 pr-4 tabular-nums text-muted-foreground">{winRate}%</td>
                          <td className={`py-2 pr-4 tabular-nums ${group.netPnlMinor > 0n ? "text-success" : group.netPnlMinor < 0n ? "text-destructive" : "text-muted-foreground"}`}>{fmt(group.netPnlMinor)}</td>
                          <td className="py-2 pr-4"><Badge variant={strength === "VERY_LIMITED" ? "secondary" : "default"}>{strength.replace("_", " ").toLowerCase()}</Badge></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {byStrategy.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No strategy-tagged trades yet.</p> : null}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <h2 className="text-sm font-semibold text-foreground">By setup (SMC/ICT classifications as recorded)</h2>
              {bySetup.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">No setup-tagged trades yet.</p>
              ) : (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {bySetup.map((group) => (
                    <li key={group.key} className="rounded-full border border-border bg-card px-3 py-1.5 text-sm">
                      <span className="text-foreground">{group.label}</span>
                      <span className="ml-2 text-xs text-muted-foreground">
                        {group.trades} trades · {group.trades > 0 ? ((group.wins / group.trades) * 100).toFixed(0) : 0}% winners · {fmt(group.netPnlMinor)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-xs text-muted-foreground">
                These are YOUR recorded classifications — the platform never verified them against chart data, and recorded differences never predict future performance.
              </p>
            </CardContent>
          </Card>

          {explanation ? (
            <Card>
              <CardContent className="p-6">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-primary">
                  <Sparkles className="size-4" aria-hidden="true" /> AI explanation {explanationProvider ? `(${explanationProvider})` : ""}
                </h2>
                <div className="mt-2">
                  <SafeMarkdown content={explanation} />
                </div>
              </CardContent>
            </Card>
          ) : null}

          <p className="text-xs text-muted-foreground">
            Win/loss distribution: {winLoss.wins}W / {winLoss.losses}L / {winLoss.breakEven}BE. Comparative findings use your single-currency records; mixed-currency selections withhold currency-dependent metrics.
          </p>
        </>
      )}
    </div>
  );
}
