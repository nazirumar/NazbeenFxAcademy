"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarClock, RefreshCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { CALENDAR_TERMS_NOTE_FALLBACK, type CalendarEvent, type CalendarResponse } from "@/components/tools/calendar-types";

const IMPACT_STYLES: Record<string, string> = {
  HIGH: "bg-destructive/15 text-destructive ring-1 ring-destructive/30",
  MEDIUM: "bg-warning/15 text-warning ring-1 ring-warning/30",
  LOW: "bg-muted text-muted-foreground",
};

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Economic calendar UI — talks ONLY to our server route (provider credentials
 * never reach the browser). Loads a rolling 7-day window, filters client-side
 * over the already-fetched window (no extra provider calls), and renders
 * honest loading/empty/stale/error/unavailable states.
 */
export function EconomicCalendar() {
  const [response, setResponse] = useState<CalendarResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [timezone, setTimezone] = useState<string>(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      return "UTC";
    }
  });
  const [currency, setCurrency] = useState("");
  const [impact, setImpact] = useState("");
  const [search, setSearch] = useState("");

  const [rangeFrom, setRangeFrom] = useState(() => isoDate(new Date()));
  const [rangeTo, setRangeTo] = useState(() => {
    const to = new Date(Date.now() + 7 * 86_400_000);
    return isoDate(to);
  });
  const [appliedRange, setAppliedRange] = useState<{ from: string; to: string } | null>(null);

  const fetchWindow = useCallback(async (from: string, to: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ from, to });
      const result = await fetch(`/api/tools/economic-calendar?${params.toString()}`);
      if (!result.ok) {
        const body = (await result.json().catch(() => null)) as { error?: { message?: string } } | null;
        setError(body?.error?.message ?? "The calendar request failed.");
        setResponse(null);
        return;
      }
      const body = (await result.json()) as CalendarResponse;
      setResponse(body);
      setAppliedRange({ from, to });
    } catch {
      setError("The calendar request failed — check your connection and try again.");
      setResponse(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await Promise.resolve();
      if (!cancelled) await fetchWindow(isoDate(new Date()), isoDate(new Date(Date.now() + 7 * 86_400_000)));
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchWindow]);

  const visibleEvents: CalendarEvent[] = useMemo(() => {
    if (!response?.events) return [];
    const searchLower = search.trim().toLowerCase();
    return response.events.filter((event) => {
      if (currency && event.currency !== currency) return false;
      if (impact && event.impact !== impact) return false;
      if (searchLower && !event.title.toLowerCase().includes(searchLower)) return false;
      return true;
    });
  }, [response, currency, impact, search]);

  const dateFormatter = useMemo(
    () => new Intl.DateTimeFormat("en", { timeZone: timezone, weekday: "short", month: "short", day: "numeric" }),
    [timezone],
  );
  const timeFormatter = useMemo(
    () => new Intl.DateTimeFormat("en", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false }),
    [timezone],
  );

  if (response && !response.configured) {
    return (
      <Card>
        <CardContent className="space-y-3 p-8 text-center">
          <CalendarClock className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-base font-semibold text-foreground">Calendar data not connected</h2>
          <p className="mx-auto max-w-md text-sm text-muted-foreground">{response.note}</p>
          <p className="text-xs text-muted-foreground">{response.terms ?? CALENDAR_TERMS_NOTE_FALLBACK}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-4 p-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Field>
              <FieldLabel htmlFor="cal-from">From</FieldLabel>
              <Input id="cal-from" type="date" value={rangeFrom} onChange={(event) => setRangeFrom(event.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="cal-to">To</FieldLabel>
              <Input id="cal-to" type="date" value={rangeTo} onChange={(event) => setRangeTo(event.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="cal-currency">Currency</FieldLabel>
              <select
                id="cal-currency"
                className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
                value={currency}
                onChange={(event) => setCurrency(event.target.value)}
              >
                <option value="">All</option>
                {["USD", "EUR", "GBP", "JPY", "AUD", "CAD", "CHF", "NZD", "CNY", "ZAR", "NGN"].map((code) => (
                  <option key={code} value={code}>{code}</option>
                ))}
              </select>
            </Field>
            <Field>
              <FieldLabel htmlFor="cal-impact">Impact</FieldLabel>
              <select
                id="cal-impact"
                className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
                value={impact}
                onChange={(event) => setImpact(event.target.value)}
              >
                <option value="">All</option>
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
              </select>
            </Field>
            <Field>
              <FieldLabel htmlFor="cal-search">Search</FieldLabel>
              <Input id="cal-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="e.g. inflation" />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" onClick={() => void fetchWindow(rangeFrom, rangeTo)} disabled={loading}>
              <RefreshCcw className="size-3.5" aria-hidden="true" /> {loading ? "Loading…" : "Load window"}
            </Button>
            <Field className="w-auto">
              <FieldLabel htmlFor="cal-tz" className="sr-only">Display timezone</FieldLabel>
              <select
                id="cal-tz"
                aria-label="Display timezone"
                className="h-9 rounded-md border border-border bg-background px-2 text-xs"
                value={timezone}
                onChange={(event) => setTimezone(event.target.value)}
              >
                <option value={Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"}>My timezone</option>
                <option value="UTC">UTC</option>
                <option value="Europe/London">London</option>
                <option value="America/New_York">New York</option>
                <option value="Asia/Tokyo">Tokyo</option>
                <option value="Australia/Sydney">Sydney</option>
                <option value="Africa/Lagos">Lagos</option>
              </select>
            </Field>
          </div>
        </CardContent>
      </Card>

      {error ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {response && response.stale ? (
        <p className="flex items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
          <AlertTriangle className="size-4" aria-hidden="true" />
          Showing cached data from {timeFormatter.format(new Date(response.fetchedAt))} ({dateFormatter.format(new Date(response.fetchedAt))}) — the provider could not be reached for a refresh.
        </p>
      ) : null}

      {loading && !response ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">Loading calendar…</p>
      ) : !loading && response && visibleEvents.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          {response.events.length === 0
            ? `No events returned for ${appliedRange ? `${appliedRange.from} → ${appliedRange.to}` : "this window"}.`
            : "No events match the current filters."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3 font-medium">When ({timezone})</th>
                <th className="px-4 py-3 font-medium">Event</th>
                <th className="px-4 py-3 font-medium">Currency</th>
                <th className="px-4 py-3 font-medium">Impact</th>
                <th className="px-4 py-3 font-medium">Previous</th>
                <th className="px-4 py-3 font-medium">Forecast</th>
                <th className="px-4 py-3 font-medium">Actual</th>
              </tr>
            </thead>
            <tbody>
              {visibleEvents.map((event) => (
                <tr key={event.id} className="border-b border-border/60 last:border-b-0">
                  <td className="px-4 py-3 text-muted-foreground">
                    {dateFormatter.format(new Date(event.datetime))} {timeFormatter.format(new Date(event.datetime))}
                  </td>
                  <td className="px-4 py-3 text-foreground">{event.title}</td>
                  <td className="px-4 py-3 text-muted-foreground">{event.currency}</td>
                  <td className="px-4 py-3">
                    {event.impact ? (
                      <Badge variant="secondary" className={IMPACT_STYLES[event.impact]}>{event.impact}</Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">{event.previous ?? "—"}</td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">{event.forecast ?? "—"}</td>
                  <td className="px-4 py-3 tabular-nums text-foreground">{event.actual ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        {response?.terms ?? CALENDAR_TERMS_NOTE_FALLBACK} Source: {response?.source ?? "Finnhub"}
        {response ? ` · last fetched ${timeFormatter.format(new Date(response.fetchedAt))}` : ""}.
      </p>
    </div>
  );
}
