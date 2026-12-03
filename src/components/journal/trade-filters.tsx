"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * Server-side filter controls for trade history: every change updates the
 * URL search params, and the server re-queries with indexes — the browser
 * never receives an unbounded trade list.
 */
export function TradeFilters({
  accounts,
  strategies,
  sessions,
}: {
  accounts: { id: string; name: string }[];
  strategies: { id: string; name: string }[];
  sessions: string[];
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    startTransition(() => router.replace(`/dashboard/journal/trades?${next.toString()}`));
  };

  const selectClass =
    "h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary";
  const value = (key: string) => params.get(key) ?? "";

  return (
    <form
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
      onSubmit={(event) => {
        event.preventDefault();
      }}
      aria-label="Trade history filters"
    >
      <label className="space-y-1 text-xs text-muted-foreground">
        Search
        <Input aria-label="Search trades" placeholder="Symbol or notes" value={value("search")} onChange={(event) => setParam("search", event.target.value)} />
      </label>
      <label className="space-y-1 text-xs text-muted-foreground">
        Status
        <select aria-label="Filter by status" className={selectClass} value={value("status")} onChange={(event) => setParam("status", event.target.value)}>
          <option value="">All statuses</option>
          <option value="OPEN">OPEN</option>
          <option value="CLOSED">CLOSED</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>
      </label>
      <label className="space-y-1 text-xs text-muted-foreground">
        Direction
        <select aria-label="Filter by direction" className={selectClass} value={value("direction")} onChange={(event) => setParam("direction", event.target.value)}>
          <option value="">Both</option>
          <option value="BUY">BUY</option>
          <option value="SELL">SELL</option>
        </select>
      </label>
      <label className="space-y-1 text-xs text-muted-foreground">
        Account
        <select aria-label="Filter by account" className={selectClass} value={value("accountId")} onChange={(event) => setParam("accountId", event.target.value)}>
          <option value="">All accounts</option>
          {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
        </select>
      </label>
      <label className="space-y-1 text-xs text-muted-foreground">
        Strategy
        <select aria-label="Filter by strategy" className={selectClass} value={value("strategyId")} onChange={(event) => setParam("strategyId", event.target.value)}>
          <option value="">All strategies</option>
          {strategies.map((strategy) => <option key={strategy.id} value={strategy.id}>{strategy.name}</option>)}
        </select>
      </label>
      <label className="space-y-1 text-xs text-muted-foreground">
        Session
        <select aria-label="Filter by session" className={selectClass} value={value("session")} onChange={(event) => setParam("session", event.target.value)}>
          <option value="">All sessions</option>
          {sessions.map((session) => <option key={session} value={session}>{session}</option>)}
        </select>
      </label>
      <label className="space-y-1 text-xs text-muted-foreground">
        Result
        <select aria-label="Filter by result" className={selectClass} value={value("result")} onChange={(event) => setParam("result", event.target.value)}>
          <option value="">All results</option>
          <option value="WIN">Winning</option>
          <option value="LOSS">Losing</option>
          <option value="BREAK_EVEN">Break-even</option>
        </select>
      </label>
      <label className="space-y-1 text-xs text-muted-foreground">
        Sort
        <select aria-label="Sort trades" className={selectClass} value={value("sort")} onChange={(event) => setParam("sort", event.target.value)}>
          <option value="date_desc">Newest first</option>
          <option value="date_asc">Oldest first</option>
          <option value="pnl_desc">P&L high → low</option>
          <option value="pnl_asc">P&L low → high</option>
          <option value="r_desc">R-multiple high → low</option>
          <option value="r_asc">R-multiple low → high</option>
        </select>
      </label>
      <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
        <label className="space-y-1 text-xs text-muted-foreground">
          From
          <Input aria-label="From date" type="date" value={value("from")} onChange={(event) => setParam("from", event.target.value)} />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          To
          <Input aria-label="To date" type="date" value={value("to")} onChange={(event) => setParam("to", event.target.value)} />
        </label>
        <Button type="button" variant="outline" onClick={() => startTransition(() => router.replace("/dashboard/journal/trades"))} disabled={pending}>
          Clear filters
        </Button>
        {pending ? <span aria-live="polite" className="self-center text-xs text-muted-foreground">Updating…</span> : null}
      </div>
    </form>
  );
}
