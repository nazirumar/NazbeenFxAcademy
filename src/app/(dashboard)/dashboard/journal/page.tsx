import Link from "next/link";
import { ArrowRight, NotebookPen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { JournalNav } from "@/components/journal/journal-nav";
import { RiskGuardrailsSummary } from "@/components/journal/risk-guardrails-summary";
import { PnlText } from "@/components/journal/pnl";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { ensureJournalStarters, listAccounts, listRules, listTrades, loadRiskTradeRows } from "@/modules/journal/data";
import { getPreferences } from "@/modules/journal/actions";
import { assessDailyRisk, parseRiskGuardrails } from "@/modules/journal/risk-guardrails";

/** Journal overview — counts from the user's own records, honest empty state. */
export default async function JournalOverviewPage() {
  const user = await requireAuthenticatedUser("/dashboard/journal");
  await ensureJournalStarters(user.id);
  const now = new Date();
  const [tradesPage, accounts, preferences, rules, riskRows] = await Promise.all([
    listTrades(user.id, { pageSize: 5 }),
    listAccounts(user.id),
    getPreferences(user.id),
    listRules(user.id),
    loadRiskTradeRows(user.id, new Date(now.getTime() - 48 * 60 * 60 * 1000)),
  ]);
  const { trades, total } = tradesPage;
  const openCount = trades.filter((trade) => trade.status === "OPEN").length;
  const guardrails = assessDailyRisk({
    config: parseRiskGuardrails(rules),
    rows: riskRows,
    timezone: preferences.timezone || "UTC",
    now,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trading journal"
        description="Record trades manually, analyze what actually happened, and improve your process — an educational journal with no broker connections and no fabricated numbers."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Trading Journal" }]}
      />
      <JournalNav />
      <RiskGuardrailsSummary snapshot={guardrails} />

      {total === 0 ? (
        <EmptyState
          icon={NotebookPen}
          title="No trades recorded yet"
          description="Record your first trade manually — prices, size, reasoning and emotions are all optional. Your analytics and calendar fill in as you journal; nothing here is ever simulated."
          note="Everything you record stays private to your account."
          action={
            <Button asChild>
              <Link href="/dashboard/journal/trades/new">
                Record your first trade <ArrowRight data-icon="inline-end" className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardContent className="p-5">
                <p className="text-sm text-muted-foreground">Total trades</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">{total}</p>
                <p className="mt-1 text-xs text-muted-foreground">{openCount} currently open</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-sm text-muted-foreground">Journal accounts</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">{accounts.length}</p>
                <p className="mt-1 text-xs text-muted-foreground">Demo and live classifications — never broker connections</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-sm text-muted-foreground">Calendar timezone</p>
                <p className="mt-1 text-lg font-semibold text-foreground">{preferences.timezone}</p>
                <p className="mt-1 text-xs text-muted-foreground">Change it in journal settings</p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-foreground">Latest trades</h2>
                <Link href="/dashboard/journal/trades" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
                  View all trades
                </Link>
              </div>
              <ul className="mt-3 divide-y divide-border">
                {trades.map((trade) => (
                  <li key={trade.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">
                        {trade.symbol} · {trade.direction}
                        <Badge variant="secondary" className="ml-2">{trade.status}</Badge>
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {trade.openAt.toISOString().slice(0, 16).replace("T", " ")} UTC{trade.strategy ? ` · ${trade.strategy.name}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <PnlText minor={trade.netPnlMinor} currency={trade.accountCurrency} size="sm" />
                      <Link href={`/dashboard/journal/trades/${trade.id}`} className="text-sm font-medium text-primary underline-offset-4 hover:underline">
                        Details
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
