"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  History,
  Loader2,
  Plus,
  RefreshCcw,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { CandleChart } from "@/components/tools/candle-chart";
import { apiGet, apiPost, formatCents, formatSignedCents } from "@/components/tools/market-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { ReplaySessionView, TradeView } from "@/modules/market-practice/types";

interface SessionSummary {
  id: string;
  createdAt: string;
  status: string;
  balanceCents: number;
  trades: number;
}

const STAMP = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function formatStamp(iso: string): string {
  return `${STAMP.format(new Date(iso))} UTC`;
}

function pnlClass(cents: number | null): string {
  if (cents === null || cents === 0) return "text-muted-foreground";
  return cents > 0 ? "text-success" : "text-destructive";
}

function TradeRow({ trade }: { trade: TradeView }) {
  return (
    <tr className="border-t border-border">
      <td className="px-2 py-2">
        <span className="flex items-center gap-1 text-xs font-medium">
          {trade.direction === "LONG" ? (
            <TrendingUp className="size-3.5 text-success" aria-hidden="true" />
          ) : (
            <TrendingDown className="size-3.5 text-destructive" aria-hidden="true" />
          )}
          {trade.direction === "LONG" ? "Long" : "Short"}
        </span>
      </td>
      <td className="px-2 py-2 font-mono text-xs">{trade.lots.toFixed(2)}</td>
      <td className="px-2 py-2 font-mono text-xs">{trade.entryPrice.toFixed(5)}</td>
      <td className="px-2 py-2 font-mono text-xs">{trade.exitPrice === null ? "—" : trade.exitPrice.toFixed(5)}</td>
      <td className="px-2 py-2 text-xs text-muted-foreground">
        {trade.status === "OPEN" ? "open" : trade.exitReason === "STOP" ? "stop" : trade.exitReason === "TARGET" ? "target" : "manual"}
      </td>
      <td className={`px-2 py-2 text-right font-mono text-xs ${pnlClass(trade.pnlCents)}`}>
        {trade.pnlCents === null ? "—" : formatSignedCents(trade.pnlCents)}
      </td>
    </tr>
  );
}

export function MarketReplayRunner() {
  const [session, setSession] = useState<ReplaySessionView | null>(null);
  const [recent, setRecent] = useState<SessionSummary[]>([]);
  const [direction, setDirection] = useState<"LONG" | "SHORT">("LONG");
  const [lots, setLots] = useState("0.10");
  const [stopPips, setStopPips] = useState("20");
  const [targetPips, setTargetPips] = useState("40");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRecent = useCallback(async () => {
    try {
      const data = await apiGet<{ sessions: SessionSummary[] }>("/api/tools/market-replay/sessions");
      setRecent(data.sessions);
    } catch {
      setRecent([]);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const data = await apiGet<{ sessions: SessionSummary[] }>("/api/tools/market-replay/sessions");
        if (active) setRecent(data.sessions);
      } catch {
        if (active) setRecent([]);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const start = useCallback(async () => {
    setBusy("create");
    setError(null);
    try {
      const created = await apiPost<{ id: string }>("/api/tools/market-replay/sessions");
      const loaded = await apiGet<ReplaySessionView>(`/api/tools/market-replay/sessions/${created.id}`);
      setSession(loaded);
      void loadRecent();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not start a session.");
    } finally {
      setBusy(null);
    }
  }, [loadRecent]);

  const open = useCallback(async (id: string) => {
    setBusy("open");
    setError(null);
    try {
      const loaded = await apiGet<ReplaySessionView>(`/api/tools/market-replay/sessions/${id}`);
      setSession(loaded);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load that session.");
    } finally {
      setBusy(null);
    }
  }, []);

  const run = useCallback(
    async (key: string, path: string, body?: unknown) => {
      setBusy(key);
      setError(null);
      try {
        const updated = await apiPost<ReplaySessionView>(path, body);
        setSession(updated);
        void loadRecent();
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "The action failed.");
      } finally {
        setBusy(null);
      }
    },
    [loadRecent],
  );

  const openTrade = useCallback(() => {
    if (!session) return;
    const parsedLots = Number(lots);
    const parsedStop = Number(stopPips);
    const parsedTarget = Number(targetPips);
    void run("trade", `/api/tools/market-replay/sessions/${session.id}/trade`, {
      direction,
      lots: parsedLots,
      stopPips: parsedStop,
      targetPips: parsedTarget,
    });
  }, [session, direction, lots, stopPips, targetPips, run]);

  const step = useCallback(() => {
    if (!session) return;
    void run("step", `/api/tools/market-replay/sessions/${session.id}/step`);
  }, [session, run]);

  const close = useCallback(() => {
    if (!session) return;
    void run("close", `/api/tools/market-replay/sessions/${session.id}/close`);
  }, [session, run]);

  const overlays = useMemo(() => {
    if (!session?.openTrade) return [];
    const trade = session.openTrade;
    return [
      { price: trade.entryPrice, label: "Entry", tone: "primary" as const },
      ...(trade.stopPrice !== null ? [{ price: trade.stopPrice, label: "SL", tone: "destructive" as const }] : []),
      ...(trade.targetPrice !== null ? [{ price: trade.targetPrice, label: "TP", tone: "success" as const }] : []),
    ];
  }, [session]);

  const markers = useMemo(() => {
    if (!session) return [];
    return session.trades.map((trade) => ({
      index: trade.entryIndex,
      price: trade.entryPrice,
      label: trade.direction === "LONG" ? "L" : "S",
      tone: trade.status === "OPEN" ? ("primary" as const) : trade.direction === "LONG" ? ("success" as const) : ("destructive" as const),
    }));
  }, [session]);

  const completed = session ? !session.canReveal || session.status === "COMPLETED" : false;
  const openPnl = session ? session.equityCents - session.balanceCents : 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 className="text-base font-semibold text-foreground">Practice execution replay</h2>
            <p className="mt-1 max-w-2xl text-xs text-muted-foreground">
              Step a frozen EUR/USD history forward one bar at a time, take long or short practice trades with a
              stop and target, and watch simulated P&amp;L. Practice balance only — never real money or real results.
            </p>
          </div>
          <Button onClick={() => void start()} disabled={busy !== null}>
            {busy === "create" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
            <span className="ml-1.5">{session ? "New session" : "Start a session"}</span>
          </Button>
        </CardContent>
      </Card>

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive" role="alert">
          {error}
        </div>
      ) : null}

      {!session ? (
        <Card>
          <CardContent className="p-5 sm:p-6">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <History className="size-4" aria-hidden="true" /> Recent sessions
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {recent.length > 0
                ? "Resume a practice session or start a fresh snapshot."
                : "No practice sessions yet. Start one to replay real EUR/USD bars."}
            </p>
            {recent.length > 0 ? (
              <ul className="mt-4 divide-y divide-border rounded-lg border border-border">
                {recent.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => void open(item.id)}
                      disabled={busy !== null}
                      className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-left text-sm transition-colors hover:bg-muted/60 disabled:opacity-60"
                    >
                      <span className="flex items-center gap-2 text-muted-foreground">
                        <History className="size-3.5" aria-hidden="true" />
                        {formatStamp(item.createdAt)}
                      </span>
                      <span className="flex items-center gap-2 text-xs">
                        <Badge variant="secondary">{item.trades} trade{item.trades === 1 ? "" : "s"}</Badge>
                        <span className="font-mono text-muted-foreground">{formatCents(item.balanceCents)}</span>
                        <span className="text-muted-foreground">·</span>
                        <span className={item.status === "COMPLETED" ? "text-muted-foreground" : "text-primary"}>
                          {item.status === "COMPLETED" ? "completed" : "in progress"}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-6">
            <Card>
              <CardContent className="p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="font-mono">
                      {session.symbol}
                    </Badge>
                    <Badge variant="outline" className="uppercase">
                      {session.timeframe}
                    </Badge>
                    <span className="text-xs text-muted-foreground">{session.sourceLabel}</span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {session.candles.length} of {session.totalBars} bars revealed
                  </span>
                </div>
                <div className="mt-4">
                  <CandleChart
                    candles={session.candles}
                    overlays={overlays}
                    markers={markers}
                    ariaLabel={`EUR/USD ${session.timeframe} replay chart with ${session.candles.length} revealed bars`}
                  />
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">{session.disclaimer}</p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4 sm:p-5">
                <h3 className="text-sm font-semibold text-foreground">Trade log</h3>
                {session.trades.length === 0 ? (
                  <p className="mt-1 text-xs text-muted-foreground">No practice trades in this session yet.</p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="text-[11px] tracking-wide text-muted-foreground uppercase">
                          <th className="px-2 py-1 font-medium">Side</th>
                          <th className="px-2 py-1 font-medium">Lots</th>
                          <th className="px-2 py-1 font-medium">Entry</th>
                          <th className="px-2 py-1 font-medium">Exit</th>
                          <th className="px-2 py-1 font-medium">Reason</th>
                          <th className="px-2 py-1 text-right font-medium">P&amp;L</th>
                        </tr>
                      </thead>
                      <tbody>
                        {session.trades.map((trade) => (
                          <TradeRow key={trade.id} trade={trade} />
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="space-y-6">
            <Card>
              <CardContent className="p-5">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Wallet className="size-4" aria-hidden="true" /> Practice account
                </div>
                <dl className="mt-3 space-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <dt className="text-muted-foreground">Balance</dt>
                    <dd className="font-mono text-foreground">{formatCents(session.balanceCents)}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-muted-foreground">Equity</dt>
                    <dd className="font-mono text-foreground">{formatCents(session.equityCents)}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-muted-foreground">Open P&amp;L</dt>
                    <dd className={`font-mono ${pnlClass(openPnl)}`}>{formatSignedCents(openPnl)}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-muted-foreground">Realized</dt>
                    <dd className={`font-mono ${pnlClass(session.realizedPnlCents)}`}>{formatSignedCents(session.realizedPnlCents)}</dd>
                  </div>
                </dl>
                <Button className="mt-4 w-full" variant="outline" onClick={step} disabled={busy !== null || completed}>
                  {busy === "step" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ChevronRight className="size-4" aria-hidden="true" />}
                  <span className="ml-1.5">{completed ? "No more bars" : "Advance one bar"}</span>
                </Button>
              </CardContent>
            </Card>

            {session.openTrade ? (
              <Card>
                <CardContent className="p-5">
                  <h3 className="text-sm font-semibold text-foreground">Open trade</h3>
                  <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                    <p className="flex items-center gap-1.5 text-foreground">
                      {session.openTrade.direction === "LONG" ? (
                        <TrendingUp className="size-4 text-success" aria-hidden="true" />
                      ) : (
                        <TrendingDown className="size-4 text-destructive" aria-hidden="true" />
                      )}
                      {session.openTrade.direction === "LONG" ? "Long" : "Short"} {session.openTrade.lots.toFixed(2)} lots
                    </p>
                    <p>
                      Entry <span className="font-mono text-foreground">{session.openTrade.entryPrice.toFixed(5)}</span> ·{" "}
                      {formatStamp(session.openTrade.entryTime)}
                    </p>
                    <p>
                      Stop <span className="font-mono text-destructive">{session.openTrade.stopPrice?.toFixed(5)}</span> · Target{" "}
                      <span className="font-mono text-success">{session.openTrade.targetPrice?.toFixed(5)}</span>
                    </p>
                  </div>
                  <Button className="mt-4 w-full" variant="destructive" onClick={close} disabled={busy !== null}>
                    {busy === "close" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                    <span className={busy === "close" ? "ml-1.5" : ""}>Close at market</span>
                  </Button>
                </CardContent>
              </Card>
            ) : completed ? (
              <Card>
                <CardContent className="p-5 text-xs text-muted-foreground">
                  This session has reached its final bar. Start a new session to keep practising.
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent className="p-5">
                  <h3 className="text-sm font-semibold text-foreground">New practice trade</h3>
                  <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label="Trade direction">
                    <Button
                      type="button"
                      variant={direction === "LONG" ? "default" : "outline"}
                      className={direction === "LONG" ? "bg-success text-white hover:bg-success/80" : ""}
                      aria-pressed={direction === "LONG"}
                      onClick={() => setDirection("LONG")}
                      disabled={busy !== null}
                    >
                      <ArrowUpRight className="size-4" aria-hidden="true" />
                      <span className="ml-1">Long</span>
                    </Button>
                    <Button
                      type="button"
                      variant={direction === "SHORT" ? "destructive" : "outline"}
                      aria-pressed={direction === "SHORT"}
                      onClick={() => setDirection("SHORT")}
                      disabled={busy !== null}
                    >
                      <ArrowDownRight className="size-4" aria-hidden="true" />
                      <span className="ml-1">Short</span>
                    </Button>
                  </div>

                  <div className="mt-3 space-y-2.5">
                    <label className="block text-xs font-medium text-foreground">
                      Lots (0.01–10.00)
                      <Input
                        className="mt-1"
                        type="number"
                        min={0.01}
                        max={10}
                        step={0.01}
                        value={lots}
                        onChange={(event) => setLots(event.target.value)}
                        disabled={busy !== null}
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block text-xs font-medium text-foreground">
                        Stop (pips)
                        <Input
                          className="mt-1"
                          type="number"
                          min={1}
                          max={500}
                          step={1}
                          value={stopPips}
                          onChange={(event) => setStopPips(event.target.value)}
                          disabled={busy !== null}
                        />
                      </label>
                      <label className="block text-xs font-medium text-foreground">
                        Target (pips)
                        <Input
                          className="mt-1"
                          type="number"
                          min={1}
                          max={500}
                          step={1}
                          value={targetPips}
                          onChange={(event) => setTargetPips(event.target.value)}
                          disabled={busy !== null}
                        />
                      </label>
                    </div>
                  </div>

                  <Button className="mt-4 w-full" onClick={openTrade} disabled={busy !== null}>
                    {busy === "trade" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
                    <span className="ml-1.5">Open practice trade</span>
                  </Button>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Fills at the current bar close. When one bar spans both stop and target, the stop is assumed to hit first.
                  </p>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardContent className="p-5">
                <Button className="w-full" variant="ghost" onClick={() => setSession(null)} disabled={busy !== null}>
                  <RefreshCcw className="size-4" aria-hidden="true" />
                  <span className="ml-1.5">Back to sessions</span>
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
