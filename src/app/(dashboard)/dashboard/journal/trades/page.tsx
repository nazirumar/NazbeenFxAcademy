import Link from "next/link";
import { NotebookPen, SearchX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { JournalNav } from "@/components/journal/journal-nav";
import { TradeFilters } from "@/components/journal/trade-filters";
import { PnlText } from "@/components/journal/pnl";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { listAccounts, listStrategies, listTrades } from "@/modules/journal/data";
import type { TradeFilters as TradeFilterQuery } from "@/modules/journal/data";

function dateParam(value: string | null, endOfDay = false): Date | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  return new Date(endOfDay ? `${value}T23:59:59Z` : `${value}T00:00:00Z`);
}


/** Trade history — server-side filtering, sorting and pagination. */
export default async function TradeHistoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requireAuthenticatedUser("/dashboard/journal/trades");
  const params = await searchParams;
  const status = params.status === "OPEN" || params.status === "CLOSED" || params.status === "CANCELLED" ? params.status : undefined;
  const direction = params.direction === "BUY" || params.direction === "SELL" ? params.direction : undefined;
  const result = params.result === "WIN" || params.result === "LOSS" || params.result === "BREAK_EVEN" ? params.result : undefined;
  const sort = (params.sort ?? "date_desc") as "date_desc" | "date_asc" | "pnl_desc" | "pnl_asc" | "r_desc" | "r_asc";
  const page = Math.max(1, Number(params.page ?? 1) || 1);

  const filters: TradeFilterQuery = {
    status,
    direction,
    result,
    sort,
    page,
    accountId: params.accountId,
    symbol: params.symbol,
    strategyId: params.strategyId,
    session: params.session,
    search: params.search,
    from: dateParam(params.from ?? null),
    to: dateParam(params.to ?? null, true),
  };

  const [list, accounts, strategies] = await Promise.all([
    listTrades(user.id, filters),
    listAccounts(user.id),
    listStrategies(user.id),
  ]);

  const sessionSample = await listTrades(user.id, { pageSize: 100 });
  const sessions = [...new Set(sessionSample.trades.map((trade) => trade.session).filter((session): session is string => session !== null))];

  const buildPageUrl = (nextPage: number) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value && key !== "page") query.set(key, value);
    }
    query.set("page", String(nextPage));
    return `/dashboard/journal/trades?${query.toString()}`;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trade history"
        description="Every trade you recorded, with server-side filters and pagination — open trades are shown but never contribute to realized performance."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Trading Journal", href: "/dashboard/journal" }, { label: "Trades" }]}
      />
      <JournalNav />

      <Card>
        <CardContent className="p-6">
          <TradeFilters accounts={accounts} strategies={strategies} sessions={sessions} />
        </CardContent>
      </Card>

      {list.total === 0 ? (
        <EmptyState
          icon={params.search || params.status || params.result ? SearchX : NotebookPen}
          title={params.search || params.status || params.result || params.symbol || params.accountId || params.strategyId || params.session || params.from || params.to || params.direction ? "No trades match these filters" : "No trades recorded yet"}
          description={
            params.search || params.status || params.result || params.symbol || params.accountId || params.strategyId || params.session || params.from || params.to || params.direction
              ? "Try clearing a filter — your history only shows trades matching what you asked for."
              : "Record trades manually to build your history. Prices, sizes and reflections are all optional."
          }
          action={
            <Button asChild>
              <Link href="/dashboard/journal/trades/new">Record a trade</Link>
            </Button>
          }
        />
      ) : (
        <Card>
          <CardContent className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">
                {list.total} trade{list.total === 1 ? "" : "s"} · page {list.page} of {list.pageCount}
              </p>
              <Button asChild size="sm"><Link href="/dashboard/journal/trades/new">Record a trade</Link></Button>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Instrument</th>
                    <th className="py-2 pr-3 font-medium">Direction</th>
                    <th className="py-2 pr-3 font-medium">Open</th>
                    <th className="py-2 pr-3 font-medium">Close</th>
                    <th className="py-2 pr-3 font-medium">Entry → Exit</th>
                    <th className="py-2 pr-3 font-medium">Net P&L</th>
                    <th className="py-2 pr-3 font-medium">R</th>
                    <th className="py-2 pr-3 font-medium">Strategy</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {list.trades.map((trade) => (
                    <tr key={trade.id} className="border-b border-border/60 last:border-b-0">
                      <td className="py-2 pr-3">
                        <Link href={`/dashboard/journal/trades/${trade.id}`} className="font-medium text-foreground underline-offset-4 hover:underline">
                          {trade.symbol}
                        </Link>
                      </td>
                      <td className="py-2 pr-3 text-muted-foreground">{trade.direction}</td>
                      <td className="py-2 pr-3 text-muted-foreground">{trade.openAt.toISOString().slice(0, 10)}</td>
                      <td className="py-2 pr-3 text-muted-foreground">{trade.closeAt?.toISOString().slice(0, 10) ?? "—"}</td>
                      <td className="py-2 pr-3 tabular-nums text-muted-foreground">
                        {trade.entryPrice.toString()} → {trade.exitPrice?.toString() ?? "—"}
                      </td>
                      <td className="py-2 pr-3"><PnlText minor={trade.netPnlMinor} currency={trade.accountCurrency} size="sm" /></td>
                      <td className="py-2 pr-3 tabular-nums text-muted-foreground">{trade.rMultiple?.toString() ?? "—"}</td>
                      <td className="py-2 pr-3 text-muted-foreground">{trade.strategy?.name ?? "—"}</td>
                      <td className="py-2 pr-3">
                        <Badge variant="secondary">{trade.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {list.pageCount > 1 ? (
              <nav aria-label="Trade history pages" className="mt-4 flex items-center justify-between text-sm">
                {list.page > 1 ? (
                  <Link className="font-medium text-primary underline-offset-4 hover:underline" href={buildPageUrl(list.page - 1)}>← Previous</Link>
                ) : <span className="text-muted-foreground">← Previous</span>}
                <span className="text-muted-foreground">Page {list.page} of {list.pageCount}</span>
                {list.page < list.pageCount ? (
                  <Link className="font-medium text-primary underline-offset-4 hover:underline" href={buildPageUrl(list.page + 1)}>Next →</Link>
                ) : <span className="text-muted-foreground">Next →</span>}
              </nav>
            ) : null}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
