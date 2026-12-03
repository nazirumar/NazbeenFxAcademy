import Link from "next/link";
import { BarChart3, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { JournalNav } from "@/components/journal/journal-nav";
import {
  BreakdownTable,
  DailyPnlBars,
  DistributionBars,
  EquityCurveChart,
} from "@/components/journal/charts";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canAccessAnalytics } from "@/modules/journal/access";
import { getOwnedAccount, loadAnalyticsRows, listAccounts, listStrategies } from "@/modules/journal/data";
import { computePerformanceMetrics, dailyPnlSeries, breakdownBy, equityCurve, rMultipleDistribution, winLossDistribution } from "@/modules/journal/analytics";
import { getPreferences } from "@/modules/journal/actions";
import { daysAgoIsoDate } from "@/modules/journal/time";
import { formatMinor } from "@/modules/journal/trade-calculations";

function dateParam(value: string | undefined, endOfDay = false): Date | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  return new Date(endOfDay ? `${value}T23:59:59Z` : `${value}T00:00:00Z`);
}

function rangeBounds(range: string, nowIso: string): { from?: Date; to?: Date } {
  const now = new Date(nowIso);
  if (range === "TODAY") {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    return { from: start, to: now };
  }
  if (range === "WEEK") {
    const start = new Date(now.getTime() - 7 * 86_400_000);
    return { from: start, to: now };
  }
  if (range === "MONTH") {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    return { from: start, to: now };
  }
  return {};
}

function MetricCard({ label, value, hint, positive }: { label: string; value: string; hint?: string; positive?: boolean | null }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`mt-1 text-lg font-semibold tabular-nums ${positive === true ? "text-success" : positive === false ? "text-destructive" : "text-foreground"}`}>
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/**
 * Performance analytics (Phase 07). Gated server-side by JOURNAL_ANALYTICS
 * per the Phase 05 pricing configuration — free users see a truthful upgrade
 * restriction, never a premium feature pretending to work.
 */
export default async function JournalAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requireAuthenticatedUser("/dashboard/journal/analytics");
  const entitled = await canAccessAnalytics(user);
  const params = await searchParams;
  const preferences = await getPreferences(user.id);

  if (!entitled) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Performance analytics"
          description="Win rate, profit factor, expectancy, drawdown and more — computed from your actual closed trades."
          crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Trading Journal", href: "/dashboard/journal" }, { label: "Analytics" }]}
        />
        <JournalNav />
        <EmptyState
          icon={Lock}
          title="Journal analytics is part of the Pro plan"
          description="Your journal, trade history, calendar, discipline tracking and reviews remain fully available. Analytics and CSV export activate with the Pro plan — the restriction is enforced on the server, not just hidden in the UI."
          note="Configure a subscription in Billing to unlock analytics."
          action={
            <Button asChild>
              <Link href="/dashboard/billing">Open Billing</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const range = (params.range ?? "ALL").toUpperCase();
  // Per-request time reference, isolated from render (see modules/journal/time).
  const nowIso = range === "TODAY" ? `${daysAgoIsoDate(0)}T23:59:59Z` : `${daysAgoIsoDate(0)}T23:59:59Z`;
  const bounds = range === "CUSTOM" ? { from: dateParam(params.from), to: dateParam(params.to, true) } : rangeBounds(range, nowIso);
  const rows = await loadAnalyticsRows(user.id, {
    from: bounds.from,
    to: bounds.to,
    accountId: params.accountId,
    symbol: params.symbol,
    strategyId: params.strategyId,
    setupId: params.setupId,
    session: params.session,
    timeframe: params.timeframe,
  });

  // Starting balance: the selected account's initial balance (drawdown baseline).
  const account = params.accountId ? await getOwnedAccount(user.id, params.accountId) : null;
  const startingBalance = account ? account.initialBalance : null;
  const currency = account?.baseCurrency ?? rows.find((row) => row.accountCurrency)?.accountCurrency ?? null;
  const metrics = computePerformanceMetrics(rows, startingBalance);
  const timezone = preferences.timezone || "UTC";
  const daily = dailyPnlSeries(rows, timezone);
  const strategies = await listStrategies(user.id);
  const strategyNames = new Map(strategies.map((strategy) => [strategy.id, strategy.name]));
  const displayCurrency = currency ?? "USD";

  const bySymbol = breakdownBy(rows, (row) => ({ key: row.symbol, label: row.symbol }));
  const byStrategy = breakdownBy(rows, (row) =>
    row.strategyId ? { key: row.strategyId, label: strategyNames.get(row.strategyId) ?? "Unknown" } : null,
  );
  const bySession = breakdownBy(rows, (row) => (row.session ? { key: row.session, label: row.session } : null));
  const rDist = rMultipleDistribution(rows);
  const winLoss = winLossDistribution(rows);
  const curve = equityCurve(rows, startingBalance, timezone);
  const metricValue = (metric: { kind: string; value?: string }, format: (raw: string) => string): string =>
    metric.kind === "value" && metric.value !== undefined ? format(metric.value) : "Not enough data";
  const minorFormat = (raw: string) => formatMinor(BigInt(raw), displayCurrency);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Performance analytics"
        description="Every metric below is computed from your closed trades only — open trades never count as realized results, and mixed-currency selections honestly show “Not enough data” instead of misleading sums."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Trading Journal", href: "/dashboard/journal" }, { label: "Analytics" }]}
      />
      <JournalNav />

      <Card>
        <CardContent className="p-6">
          <form className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6" action="/dashboard/journal/analytics" method="get" aria-label="Analytics filters">
            <label className="space-y-1 text-xs text-muted-foreground">
              Range
              <select name="range" defaultValue={range} className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm">
                <option value="ALL">All time</option>
                <option value="TODAY">Today</option>
                <option value="WEEK">This week (7d)</option>
                <option value="MONTH">This month</option>
                <option value="CUSTOM">Custom</option>
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              From
              <input name="from" type="date" defaultValue={params.from ?? ""} className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm" />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              To
              <input name="to" type="date" defaultValue={params.to ?? ""} className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm" />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              Account
              <select name="accountId" defaultValue={params.accountId ?? ""} className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm">
                <option value="">All</option>
                {(await listAccounts(user.id)).map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              Strategy
              <select name="strategyId" defaultValue={params.strategyId ?? ""} className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm">
                <option value="">All</option>
                {strategies.map((strategy) => (
                  <option key={strategy.id} value={strategy.id}>{strategy.name}</option>
                ))}
              </select>
            </label>
            <div className="flex items-end">
              <Button type="submit" size="sm" className="w-full">
                <BarChart3 className="size-3.5" aria-hidden="true" /> Apply filters
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {metrics.closedTrades === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="Not enough data yet"
          description="Close and record trades (with an account selected) to unlock these metrics — nothing here is estimated or fabricated from thin air."
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="Total trades" value={String(metrics.totalTrades)} hint={`${metrics.closedTrades} closed · ${metrics.openTrades} open · ${metrics.cancelledTrades} cancelled`} />
            <MetricCard label="Win rate" value={metricValue(metrics.winRatePercent, (raw) => `${raw}%`)} hint={`${metrics.winningTrades}W / ${metrics.losingTrades}L / ${metrics.breakEvenTrades}BE`} />
            <MetricCard label="Net P&L" value={metricValue(metrics.netPnlMinor, minorFormat)} positive={metrics.netPnlMinor.kind === "value" ? BigInt(metrics.netPnlMinor.value) >= 0n : null} />
            <MetricCard label="Profit factor" value={metricValue(metrics.profitFactor, (raw) => raw)} hint="Gross profit ÷ |gross loss|" />
            <MetricCard label="Gross profit" value={metricValue(metrics.grossProfitMinor, minorFormat)} positive />
            <MetricCard label="Gross loss" value={metricValue(metrics.grossLossMinor, minorFormat)} positive={false} />
            <MetricCard label="Average win" value={metricValue(metrics.averageWinMinor, minorFormat)} />
            <MetricCard label="Average loss" value={metricValue(metrics.averageLossMinor, minorFormat)} />
            <MetricCard label="Expectancy" value={metricValue(metrics.expectancyMinor, minorFormat)} hint="Σ realized net ÷ closed trades" />
            <MetricCard label="Average R" value={metricValue(metrics.averageRMultiple, (raw) => raw)} />
            <MetricCard label="Max drawdown" value={metricValue(metrics.maxDrawdownMinor, minorFormat)} hint={metrics.maxDrawdownPercent.kind === "value" ? `${metrics.maxDrawdownPercent.value}% of peak` : "From the account's initial balance"} positive={false} />
            <MetricCard label="Avg planned / realized risk" value={metricValue(metrics.averagePlannedRiskMinor, minorFormat)} hint={`Realized: ${metricValue(metrics.averageRealizedRiskMinor, minorFormat)}`} />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardContent className="p-6">
                <h2 className="text-sm font-semibold text-foreground">Equity curve</h2>
                <p className="mt-1 text-xs text-muted-foreground">Realized equity from the account initial balance ({startingBalance !== null ? formatMinor(startingBalance, displayCurrency) : "unknown"}) — closed trades only.</p>
                <div className="mt-3">
                  <EquityCurveChart points={curve} currency={displayCurrency} />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-6">
                <h2 className="text-sm font-semibold text-foreground">Daily realized P&L</h2>
                <p className="mt-1 text-xs text-muted-foreground">Per local day ({timezone}), attributed to the close date.</p>
                <div className="mt-3">
                  <DailyPnlBars points={daily.map((point) => ({ date: point.date, netPnlMinor: point.netPnlMinor, trades: point.trades }))} currency={displayCurrency} />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-6">
                <h2 className="text-sm font-semibold text-foreground">Win / loss distribution</h2>
                <ul className="mt-3 grid grid-cols-3 gap-3 text-center">
                  <li className="rounded-lg border border-border p-3"><p className="text-lg font-semibold text-success">{winLoss.wins}</p><p className="text-xs text-muted-foreground">Wins</p></li>
                  <li className="rounded-lg border border-border p-3"><p className="text-lg font-semibold text-destructive">{winLoss.losses}</p><p className="text-xs text-muted-foreground">Losses</p></li>
                  <li className="rounded-lg border border-border p-3"><p className="text-lg font-semibold text-muted-foreground">{winLoss.breakEven}</p><p className="text-xs text-muted-foreground">Break-even</p></li>
                </ul>
                <h3 className="mt-5 text-sm font-semibold text-foreground">R-multiple distribution</h3>
                <div className="mt-2">
                  <DistributionBars items={rDist} />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-6">
                <h2 className="text-sm font-semibold text-foreground">Performance by instrument</h2>
                <div className="mt-3">
                  <BreakdownTable rows={bySymbol} currency={displayCurrency} />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-6">
                <h2 className="text-sm font-semibold text-foreground">Performance by strategy</h2>
                <div className="mt-3">
                  <BreakdownTable rows={byStrategy} currency={displayCurrency} />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-6">
                <h2 className="text-sm font-semibold text-foreground">Performance by session</h2>
                <div className="mt-3">
                  <BreakdownTable rows={bySession} currency={displayCurrency} />
                </div>
              </CardContent>
            </Card>
          </div>

          {metrics.mixedCurrency ? (
            <p className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
              Your selection spans multiple account currencies — currency-dependent metrics show “Not enough data” rather than mixing amounts. Filter to a single account for full metrics.
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            Definitions: win rate = winning closed ÷ eligible closed; profit factor = gross profit ÷ |gross loss|; expectancy = Σ realized net ÷ closed trades; realized R = net ÷ planned monetary risk where planned risk was recorded; max drawdown = largest peak-to-trough decline of the realized equity series starting from the account initial balance. All computed from your records — never simulated.
          </p>
        </>
      )}
    </div>
  );
}
