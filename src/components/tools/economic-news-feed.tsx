"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EconomicNewsList, NewsSourceStrip, NewsStaleNotice } from "@/components/tools/economic-news-list";
import type { NewsFeedResponse } from "@/modules/news/types";

type CurrencyFilter = "ALL" | "EUR" | "USD";

const FILTERS: Array<{ id: CurrencyFilter; label: string }> = [
  { id: "ALL", label: "EUR + USD" },
  { id: "EUR", label: "EUR only" },
  { id: "USD", label: "USD only" },
];

// Same request used by the mount effect and the manual refresh button. Keeping
// the fetch outside the component lets the effect await it before touching
// state, which keeps renders predictable (no synchronous setState in effects).
async function requestFeed(days: number): Promise<NewsFeedResponse> {
  const response = await fetch(`/api/tools/economic-news?days=${days}`, { cache: "no-store" });
  const payload = (await response.json()) as NewsFeedResponse;
  if (!response.ok || !payload.ok) {
    return {
      ...payload,
      ok: false,
      error: payload.error ?? { code: "UNAVAILABLE", message: "The news feed is unavailable right now." },
    };
  }
  return payload;
}

export function EconomicNewsFeed({ days = 14 }: { days?: number }) {
  const [data, setData] = useState<NewsFeedResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<CurrencyFilter>("ALL");
  // Captured when a response arrives so upcoming/released stay stable between
  // renders instead of reading the clock during render.
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await requestFeed(days);
      setData(payload);
      setNow(Date.now());
      if (!payload.ok) {
        setError(payload.error?.message ?? "The news feed is unavailable right now.");
      }
    } catch {
      setError("The news feed could not be loaded. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const payload = await requestFeed(days);
        if (!active) return;
        setData(payload);
        setNow(Date.now());
        if (!payload.ok) {
          setError(payload.error?.message ?? "The news feed is unavailable right now.");
        }
      } catch {
        if (active) setError("The news feed could not be loaded. Check your connection and try again.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [days]);

  const visible = useMemo(() => {
    const events = data?.events ?? [];
    return filter === "ALL" ? events : events.filter((event) => event.currency === filter);
  }, [data, filter]);

  const upcoming = visible.filter((event) => Date.parse(event.eventAt) >= now);
  const released = visible.filter((event) => Date.parse(event.eventAt) < now);

  return (
    <Card>
      <CardContent className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">High-impact EUR/USD news</h2>
            <p className="mt-1 max-w-2xl text-xs text-muted-foreground">
              Collected from the MyFXBook and ForexFactory economic calendars by a browser scraper. Only higher-impact
              EUR and USD events are kept. Times are UTC and every event links back to its source.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <RefreshCcw className="size-3.5" aria-hidden="true" />}
            <span className="ml-1.5">Refresh</span>
          </Button>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label="Filter news by currency">
          {FILTERS.map((option) => (
            <Button
              key={option.id}
              type="button"
              size="sm"
              variant={filter === option.id ? "default" : "outline"}
              className="h-7 px-2 text-xs"
              aria-pressed={filter === option.id}
              onClick={() => setFilter(option.id)}
            >
              {option.label}
            </Button>
          ))}
        </div>

        {data ? (
          <div className="mt-4 space-y-3">
            <NewsSourceStrip sources={data.sources} />
            <NewsStaleNotice sources={data.sources} />
          </div>
        ) : null}

        {loading && !data ? (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-border p-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Loading stored events…
          </div>
        ) : error ? (
          <div className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">{error}</div>
        ) : (
          <div className="mt-5 space-y-6">
            {upcoming.length > 0 ? (
              <div>
                <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Upcoming</h3>
                <EconomicNewsList events={upcoming} />
              </div>
            ) : null}
            {released.length > 0 ? (
              <div>
                <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Recently released</h3>
                <EconomicNewsList events={released} />
              </div>
            ) : null}
            {upcoming.length === 0 && released.length === 0 ? (
              <EconomicNewsList events={[]} emptyNote={data?.note} />
            ) : null}
          </div>
        )}

        {data?.note && (upcoming.length > 0 || released.length > 0) ? (
          <p className="mt-4 text-[11px] text-muted-foreground">{data.note}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
