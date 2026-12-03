import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { JournalNav } from "@/components/journal/journal-nav";
import { PnlText } from "@/components/journal/pnl";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getOwnedAccount, loadAnalyticsRows, listAccounts, listStrategies } from "@/modules/journal/data";
import { getPreferences } from "@/modules/journal/actions";
import { buildMonthGrid, groupByCloseDay, monthLabel, shiftMonth } from "@/modules/journal/reports";
import { formatMinor } from "@/modules/journal/trade-calculations";

/**
 * Trading calendar — realized P&L attributed to the trade's LOCAL close day
 * in the user's configured timezone. Only CLOSED trades contribute; empty
 * days stay empty (nothing is invented to fill the grid).
 */
export default async function JournalCalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requireAuthenticatedUser("/dashboard/journal/calendar");
  const params = await searchParams;
  const month = /^\d{4}-\d{2}-\d{2}$/.test(params.month ?? "") ? params.month! : new Date().toISOString().slice(0, 8) + "01";
  const preferences = await getPreferences(user.id);
  const timezone = preferences.timezone || "UTC";

  const rows = await loadAnalyticsRows(user.id, {
    accountId: params.accountId,
    strategyId: params.strategyId,
  });
  const days = groupByCloseDay(rows, timezone);
  const grid = buildMonthGrid(month, days);
  const monthDays = grid.flat().filter((cell) => cell.inMonth && cell.day);
  const monthNet = monthDays.reduce((acc, cell) => acc + cell.day!.netPnlMinor, 0n);
  const monthTrades = monthDays.reduce((acc, cell) => acc + cell.day!.trades, 0);
  const currency = monthDays.find((cell) => cell.day!.currency)?.day!.currency ?? null;
  const displayCurrency = currency ?? (params.accountId ? (await getOwnedAccount(user.id, params.accountId))?.baseCurrency : null) ?? "USD";

  const monthQuery = (delta: number) => `/dashboard/journal/calendar?month=${shiftMonth(month, delta)}${params.accountId ? `&accountId=${params.accountId}` : ""}${params.strategyId ? `&strategyId=${params.strategyId}` : ""}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trading calendar"
        description={`Realized daily results in your timezone (${timezone}), attributed to each trade's close date. Only closed trades count; empty days are empty because nothing happened.`}
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Trading Journal", href: "/dashboard/journal" }, { label: "Calendar" }]}
      />
      <JournalNav />

      <Card>
        <CardContent className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Button asChild size="sm" variant="outline"><Link href={monthQuery(-1)} aria-label="Previous month">←</Link></Button>
              <h2 className="text-base font-semibold text-foreground">{monthLabel(month)}</h2>
              <Button asChild size="sm" variant="outline"><Link href={monthQuery(1)} aria-label="Next month">→</Link></Button>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              <span>{monthTrades} closed trade{monthTrades === 1 ? "" : "s"} this month</span>
              <PnlText minor={monthTrades > 0 ? monthNet : null} currency={displayCurrency} size="sm" />
            </div>
          </div>

          <form className="mt-4 flex flex-wrap items-end gap-3" action="/dashboard/journal/calendar" method="get">
            <input type="hidden" name="month" value={month} />
            <label className="space-y-1 text-xs text-muted-foreground">
              Account
              <select name="accountId" defaultValue={params.accountId ?? ""} className="h-9 rounded-md border border-border bg-background px-2 text-sm">
                <option value="">All accounts</option>
                {(await listAccounts(user.id)).map((account) => (
                  <option key={account.id} value={account.id}>{account.name}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              Strategy
              <select name="strategyId" defaultValue={params.strategyId ?? ""} className="h-9 rounded-md border border-border bg-background px-2 text-sm">
                <option value="">All strategies</option>
                {(await listStrategies(user.id)).map((strategy) => (
                  <option key={strategy.id} value={strategy.id}>{strategy.name}</option>
                ))}
              </select>
            </label>
            <Button type="submit" size="sm" variant="outline">Apply</Button>
          </form>

          <div className="mt-5 grid grid-cols-7 gap-1.5 text-center text-xs uppercase tracking-wide text-muted-foreground">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
              <div key={day} className="py-1">{day}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {grid.flat().map((cell) => {
              const day = cell.day;
              return (
                <div
                  key={cell.date}
                  className={`min-h-20 rounded-lg border p-1.5 text-left ${
                    cell.inMonth ? "border-border bg-card" : "border-transparent bg-transparent"
                  } ${cell.weekend && cell.inMonth ? "bg-secondary/40" : ""}`}
                >
                  {cell.inMonth ? (
                    <>
                      <p className="text-xs tabular-nums text-muted-foreground">{Number(cell.date.slice(8, 10))}</p>
                      {day ? (
                        <Link
                          href={`/dashboard/journal/trades?from=${cell.date}&to=${cell.date}&status=CLOSED`}
                          className="mt-1 block rounded bg-secondary/60 px-1.5 py-1"
                        >
                          <span className="block text-[10px] text-muted-foreground">{day.trades} trade{day.trades === 1 ? "" : "s"}</span>
                          <span className={`block text-xs font-medium tabular-nums ${day.netPnlMinor > 0n ? "text-success" : day.netPnlMinor < 0n ? "text-destructive" : "text-muted-foreground"}`}>
                            {day.currency
                              ? formatMinor(day.netPnlMinor, day.currency)
                              : `Mixed (${day.wins}W/${day.losses}L)`}
                          </span>
                        </Link>
                      ) : null}
                    </>
                  ) : null}
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            Click a day to see its closed trades. Times and day boundaries follow your journal timezone ({timezone}).
          </p>
        </CardContent>
      </Card>

      {rows.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="No closed trades in this period"
          description="The calendar fills in as you record and close trades. Days without activity stay empty — no artificial data is ever added."
        />
      ) : null}
    </div>
  );
}
