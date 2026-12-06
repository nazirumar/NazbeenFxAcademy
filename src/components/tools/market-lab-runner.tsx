"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  History,
  Loader2,
  MinusCircle,
  RefreshCcw,
  Target,
  XCircle,
} from "lucide-react";
import { CandleChart } from "@/components/tools/candle-chart";
import { apiGet, apiPost } from "@/components/tools/market-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import type { DrillView } from "@/modules/market-practice/types";

interface DrillSummary {
  id: string;
  createdAt: string;
  cursor: number;
  status: string;
  predictions: number;
  correct: number;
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

function OutcomeBadge({ outcome }: { outcome: "CORRECT" | "INCORRECT" | "FLAT" | null }) {
  if (outcome === null) {
    return (
      <Badge variant="outline" className="gap-1">
        <MinusCircle className="size-3" aria-hidden="true" /> Pending
      </Badge>
    );
  }
  if (outcome === "CORRECT") {
    return (
      <Badge className="gap-1 bg-success/15 text-success ring-1 ring-success/30">
        <CheckCircle2 className="size-3" aria-hidden="true" /> Correct
      </Badge>
    );
  }
  if (outcome === "INCORRECT") {
    return (
      <Badge className="gap-1 bg-destructive/15 text-destructive ring-1 ring-destructive/30">
        <XCircle className="size-3" aria-hidden="true" /> Incorrect
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="gap-1">
      <MinusCircle className="size-3" aria-hidden="true" /> Flat
    </Badge>
  );
}

export function MarketLabRunner() {
  const [drill, setDrill] = useState<DrillView | null>(null);
  const [recent, setRecent] = useState<DrillSummary[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRecent = useCallback(async () => {
    try {
      const data = await apiGet<{ drills: DrillSummary[] }>("/api/tools/market-lab/drills");
      setRecent(data.drills);
    } catch {
      // A list failure should not block starting a fresh drill.
      setRecent([]);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const data = await apiGet<{ drills: DrillSummary[] }>("/api/tools/market-lab/drills");
        if (active) setRecent(data.drills);
      } catch {
        if (active) setRecent([]);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const startDrill = useCallback(async () => {
    setBusy("create");
    setError(null);
    try {
      const created = await apiPost<{ id: string }>("/api/tools/market-lab/drills");
      const loaded = await apiGet<DrillView>(`/api/tools/market-lab/drills/${created.id}`);
      setDrill(loaded);
      setNote("");
      void loadRecent();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not start a drill.");
    } finally {
      setBusy(null);
    }
  }, [loadRecent]);

  const openDrill = useCallback(async (id: string) => {
    setBusy("open");
    setError(null);
    try {
      const loaded = await apiGet<DrillView>(`/api/tools/market-lab/drills/${id}`);
      setDrill(loaded);
      setNote("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load that drill.");
    } finally {
      setBusy(null);
    }
  }, []);

  const predict = useCallback(
    async (direction: "UP" | "DOWN") => {
      if (!drill) return;
      setBusy("predict");
      setError(null);
      try {
        const updated = await apiPost<DrillView>(`/api/tools/market-lab/drills/${drill.id}/predict`, {
          direction,
          atIndex: drill.cursor,
          note: note.trim() || null,
        });
        setDrill(updated);
        setNote("");
        void loadRecent();
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Could not record the read.");
      } finally {
        setBusy(null);
      }
    },
    [drill, note, loadRecent],
  );

  const lastBar = drill?.candles.at(-1) ?? null;
  const completed = drill ? !drill.canReveal || drill.status === "COMPLETED" : false;

  const markers = useMemo(() => {
    if (!drill) return [];
    return drill.predictions.map((prediction) => ({
      index: prediction.atIndex,
      price: prediction.atClose,
      label: prediction.direction === "UP" ? "▲" : "▼",
      tone: prediction.outcome === "CORRECT" ? ("success" as const) : prediction.outcome === "INCORRECT" ? ("destructive" as const) : ("primary" as const),
    }));
  }, [drill]);

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 className="text-base font-semibold text-foreground">Bar-by-bar analysis drills</h2>
            <p className="mt-1 max-w-2xl text-xs text-muted-foreground">
              Each drill freezes a real EUR/USD snapshot. Only the bars up to the current point are shown;
              your up/down read is scored against the next bar the moment you submit it. Nothing here is live money.
            </p>
          </div>
          <Button onClick={() => void startDrill()} disabled={busy !== null}>
            {busy === "create" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <RefreshCcw className="size-4" aria-hidden="true" />}
            <span className="ml-1.5">{drill ? "New drill" : "Start a drill"}</span>
          </Button>
        </CardContent>
      </Card>

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive" role="alert">
          {error}
        </div>
      ) : null}

      {!drill ? (
        <Card>
          <CardContent className="p-5 sm:p-6">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Target className="size-4" aria-hidden="true" /> Pick up where you left off
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {recent.length > 0
                ? "Open one of your recent drills, or start a new snapshot."
                : "You have no drills yet. Start one to begin a deliberate-practice session."}
            </p>
            {recent.length > 0 ? (
              <ul className="mt-4 divide-y divide-border rounded-lg border border-border">
                {recent.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => void openDrill(item.id)}
                      disabled={busy !== null}
                      className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-left text-sm transition-colors hover:bg-muted/60 disabled:opacity-60"
                    >
                      <span className="flex items-center gap-2 text-muted-foreground">
                        <History className="size-3.5" aria-hidden="true" />
                        {formatStamp(item.createdAt)}
                      </span>
                      <span className="flex items-center gap-2 text-xs">
                        <Badge variant="secondary">
                          {item.predictions} read{item.predictions === 1 ? "" : "s"}
                        </Badge>
                        <span className="text-muted-foreground">
                          {item.predictions > 0 ? `${item.correct}/${item.predictions} correct` : "unscored"}
                        </span>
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
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Card>
            <CardContent className="p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge variant="secondary" className="font-mono">
                    {drill.symbol}
                  </Badge>
                  <Badge variant="outline" className="uppercase">
                    {drill.timeframe}
                  </Badge>
                  <span className="text-xs text-muted-foreground">{drill.sourceLabel}</span>
                </div>
                <span className="text-xs text-muted-foreground">
                  {drill.candles.length} of {drill.totalBars} bars revealed
                </span>
              </div>
              <div className="mt-4">
                <CandleChart
                  candles={drill.candles}
                  markers={markers}
                  ariaLabel={`EUR/USD ${drill.timeframe} candlestick chart with ${drill.candles.length} revealed bars`}
                />
              </div>
              {lastBar ? (
                <p className="mt-3 text-xs text-muted-foreground">
                  Last revealed bar: <span className="font-mono text-foreground">{formatStamp(lastBar.t)}</span> · close{" "}
                  <span className="font-mono text-foreground">{lastBar.c.toFixed(5)}</span>
                </p>
              ) : null}
              <p className="mt-2 text-[11px] text-muted-foreground">{drill.disclaimer}</p>
            </CardContent>
          </Card>

          <div className="space-y-6">
            <Card>
              <CardContent className="p-5">
                <h3 className="text-sm font-semibold text-foreground">Your read</h3>
                {completed ? (
                  <div className="mt-3 rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                    This drill has reached its final bar. Start a new drill to keep practising.
                  </div>
                ) : (
                  <>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Will the next bar close higher or lower than the current close?
                    </p>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <Button
                        onClick={() => void predict("UP")}
                        disabled={busy !== null}
                        className="bg-success text-white hover:bg-success/80"
                      >
                        {busy === "predict" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ArrowUpRight className="size-4" aria-hidden="true" />}
                        <span className="ml-1">Up</span>
                      </Button>
                      <Button
                        onClick={() => void predict("DOWN")}
                        disabled={busy !== null}
                        variant="destructive"
                      >
                        {busy === "predict" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ArrowDownRight className="size-4" aria-hidden="true" />}
                        <span className="ml-1">Down</span>
                      </Button>
                    </div>
                    <label htmlFor="lab-note" className="mt-4 block text-xs font-medium text-foreground">
                      Note (optional)
                    </label>
                    <Textarea
                      id="lab-note"
                      value={note}
                      maxLength={2000}
                      onChange={(event) => setNote(event.target.value)}
                      placeholder="What are you seeing? Structure, levels, momentum…"
                      className="mt-1.5 min-h-20 text-sm"
                    />
                  </>
                )}

                <div className="mt-4 grid grid-cols-2 gap-2 rounded-lg border border-border p-3 text-center">
                  <div>
                    <div className="text-lg font-semibold text-foreground">{drill.stats.settled}</div>
                    <div className="text-[11px] text-muted-foreground">scored reads</div>
                  </div>
                  <div>
                    <div className="text-lg font-semibold text-foreground">
                      {drill.stats.accuracy === null ? "—" : `${drill.stats.accuracy}%`}
                    </div>
                    <div className="text-[11px] text-muted-foreground">accuracy</div>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <h3 className="text-sm font-semibold text-foreground">Prediction log</h3>
                {drill.predictions.length === 0 ? (
                  <p className="mt-1 text-xs text-muted-foreground">No reads recorded in this drill yet.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {drill.predictions
                      .slice()
                      .reverse()
                      .map((prediction) => (
                        <li key={prediction.id} className="rounded-lg border border-border p-2.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1 font-medium text-foreground">
                              {prediction.direction === "UP" ? (
                                <ArrowUpRight className="size-3.5 text-success" aria-hidden="true" />
                              ) : (
                                <ArrowDownRight className="size-3.5 text-destructive" aria-hidden="true" />
                              )}
                              {prediction.direction === "UP" ? "Up" : "Down"}
                            </span>
                            <OutcomeBadge outcome={prediction.outcome} />
                          </div>
                          <p className="mt-1 text-muted-foreground">
                            {formatStamp(prediction.atTime)} · {prediction.atClose.toFixed(5)} →{" "}
                            {prediction.resolvedClose === null ? "…" : prediction.resolvedClose.toFixed(5)}
                          </p>
                          {prediction.note ? <p className="mt-1 text-foreground/80">{prediction.note}</p> : null}
                        </li>
                      ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
