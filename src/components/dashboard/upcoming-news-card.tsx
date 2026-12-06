import Link from "next/link";
import { CalendarClock, ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { NewsFeedEvent } from "@/modules/news/types";

/**
 * Compact dashboard card for the stored high-impact EUR/USD calendar. Times are
 * absolute UTC values; nothing is invented to fill an empty window.
 */

const DAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  weekday: "short",
  day: "2-digit",
  month: "short",
});

const TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function UpcomingNewsCard({ events }: { events: NewsFeedEvent[] }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <CalendarClock className="size-4" aria-hidden="true" />
          High-impact news
        </h2>
        <Link
          href="/dashboard/news"
          className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline"
        >
          All events <ArrowRight className="size-3" aria-hidden="true" />
        </Link>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Higher-impact EUR and USD releases, in UTC, scraped from MyFXBook and ForexFactory.
      </p>
      <div className="mt-3 flex-1">
        {events.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
            No high-impact EUR/USD events are stored for the next two weeks yet. Nothing is invented to fill the gap.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {events.map((event) => (
              <li key={event.id} className="flex items-start justify-between gap-3 p-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      {event.currency}
                    </Badge>
                    <span className="truncate text-sm font-medium text-foreground">{event.title}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {DAY.format(new Date(event.eventAt))} · {TIME.format(new Date(event.eventAt))} UTC
                    {event.actual ? ` · actual ${event.actual}` : event.forecast ? ` · forecast ${event.forecast}` : ""}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
