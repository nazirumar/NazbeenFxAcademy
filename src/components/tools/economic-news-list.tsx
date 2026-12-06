import { AlertTriangle, CalendarClock, Radio } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { NewsFeedEvent, NewsFeedSource } from "@/modules/news/types";

/**
 * Presentational high-impact EUR/USD feed. Works in a Server Component and
 * under the client wrapper. Times are absolute UTC values from the database —
 * no relative "in 5 minutes" copy that could drift between renders.
 */

const DAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  weekday: "short",
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const STAMP = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

function groupByDay(events: NewsFeedEvent[]): Array<{ key: string; label: string; events: NewsFeedEvent[] }> {
  const groups: Array<{ key: string; label: string; events: NewsFeedEvent[] }> = [];
  for (const event of events) {
    const key = dayKey(event.eventAt);
    let group = groups.find((entry) => entry.key === key);
    if (!group) {
      group = { key, label: DAY.format(new Date(event.eventAt)), events: [] };
      groups.push(group);
    }
    group.events.push(event);
  }
  return groups;
}

function value(label: string, value: string | null): string {
  return value === null ? "—" : `${label} ${value}`;
}

export function NewsSourceStrip({ sources }: { sources: NewsFeedSource[] }) {
  if (sources.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {sources.map((source) => (
        <span
          key={source.source}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ring-1",
            source.stale
              ? "bg-warning/10 text-warning ring-warning/30"
              : "bg-success/10 text-success ring-success/30",
          )}
          title={source.note ?? undefined}
        >
          <Radio className="size-3" aria-hidden="true" />
          {source.label}:{" "}
          {source.lastSeenAt ? `seen ${STAMP.format(new Date(source.lastSeenAt))} UTC` : "never scraped"}
          {source.stale ? " (stale)" : ""}
        </span>
      ))}
    </div>
  );
}

export function EconomicNewsList({
  events,
  emptyNote,
}: {
  events: NewsFeedEvent[];
  emptyNote?: string;
}) {
  if (events.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
        <div className="flex items-center gap-2 font-medium text-foreground">
          <CalendarClock className="size-4" aria-hidden="true" />
          No stored high-impact EUR/USD events
        </div>
        <p className="mt-2">
          {emptyNote ??
            "The browser scraper has not stored any higher-impact EUR/USD events in this window yet. Nothing is invented to fill the gap."}
        </p>
      </div>
    );
  }

  const groups = groupByDay(events);
  return (
    <div className="space-y-6">
      {groups.map((group) => (
        <section key={group.key} aria-label={group.label}>
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {group.label} <span className="font-normal normal-case">(UTC)</span>
          </h3>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {group.events.map((event) => (
              <li key={event.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="w-14 shrink-0 font-mono text-sm text-foreground">{TIME.format(new Date(event.eventAt))}</div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="secondary" className="font-mono text-[10px]">
                        {event.currency}
                      </Badge>
                      <Badge variant="secondary" className="bg-destructive/15 text-[10px] tracking-wide text-destructive uppercase ring-1 ring-destructive/30">
                        High impact
                      </Badge>
                      <span className="text-[10px] tracking-wide text-muted-foreground uppercase">{event.source === "MYFXBOOK" ? "MyFXBook" : "ForexFactory"}</span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-foreground">{event.title}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {value("Actual", event.actual)} · {value("Forecast", event.forecast)} · {value("Previous", event.previous)}
                    </p>
                  </div>
                </div>
                <a
                  href={event.sourceUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="shrink-0 text-xs font-medium text-primary underline-offset-4 hover:underline"
                >
                  Source
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function NewsStaleNotice({ sources }: { sources: NewsFeedSource[] }) {
  const stale = sources.filter((source) => source.stale);
  if (stale.length === 0) return null;
  return (
    <div className="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div>
        <p className="font-medium">Some sources have not been refreshed in over 24 hours.</p>
        <p className="mt-0.5">
          Last known observations: {stale.map((source) => `${source.label} — ${source.lastSeenAt ? `${STAMP.format(new Date(source.lastSeenAt))} UTC` : "never"}`).join("; ")}.
          Run the browser scraper (`npm run news:scrape`) or wait for the scheduled refresh.
        </p>
      </div>
    </div>
  );
}
