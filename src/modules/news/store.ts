import "server-only";
import { db } from "@/lib/db";
import { isStale } from "@/modules/news/parse";
import type { NewsFeedEvent, NewsFeedSource, NewsSourceId } from "@/modules/news/types";

/**
 * Read model for the stored high-impact EUR/USD calendar.
 *
 * The browser scraper (scripts/scrape-economic-news.ts) writes rows; pages and
 * the API only read from Postgres. That keeps request latency independent of
 * the upstream sites and lets the UI show exactly when each source was last
 * observed instead of pretending the feed is live.
 */

const SOURCE_LABEL: Record<NewsSourceId, string> = {
  MYFXBOOK: "MyFXBook",
  FOREXFACTORY: "ForexFactory",
};

const SOURCE_ORDER: NewsSourceId[] = ["MYFXBOOK", "FOREXFACTORY"];

const DEFAULT_WINDOW_DAYS = 14;
/** Keep released events briefly so "actual" prints stay reviewable. */
const RECENT_PAST_HOURS = 18;

export interface NewsFeedQuery {
  currency?: "EUR" | "USD";
  windowDays?: number;
  limit?: number;
  now?: Date;
}

export async function getNewsFeed(query: NewsFeedQuery = {}): Promise<{
  events: NewsFeedEvent[];
  sources: NewsFeedSource[];
  generatedAt: string;
}> {
  const now = query.now ?? new Date();
  const windowDays = Math.min(Math.max(query.windowDays ?? DEFAULT_WINDOW_DAYS, 1), 45);
  const limit = Math.min(Math.max(query.limit ?? 60, 1), 200);
  const from = new Date(now.getTime() - RECENT_PAST_HOURS * 60 * 60_000);
  const to = new Date(now.getTime() + windowDays * 24 * 60 * 60_000);

  const [rows, grouped, syncRows] = await Promise.all([
    db.economicNewsEvent.findMany({
      where: {
        eventAt: { gte: from, lte: to },
        ...(query.currency ? { currency: query.currency } : {}),
      },
      orderBy: { eventAt: "asc" },
      take: limit,
    }),
    db.economicNewsEvent.groupBy({
      by: ["source"],
      _max: { lastSeenAt: true },
    }),
    db.economicNewsSync.findMany({
      orderBy: { startedAt: "desc" },
      take: 20,
    }),
  ]);

  const lastSeen = new Map(grouped.map((row) => [row.source as NewsSourceId, row._max.lastSeenAt?.toISOString() ?? null]));
  const latestSync = new Map<NewsSourceId, (typeof syncRows)[number]>();
  for (const row of syncRows) {
    const source = row.source as NewsSourceId;
    if (!latestSync.has(source)) latestSync.set(source, row);
  }

  const sources: NewsFeedSource[] = SOURCE_ORDER.map((source) => {
    const sync = latestSync.get(source);
    const seenAt = lastSeen.get(source) ?? null;
    const status = (sync?.status as NewsFeedSource["status"] | undefined) ?? "NEVER";
    return {
      source,
      label: SOURCE_LABEL[source],
      lastSeenAt: seenAt,
      lastSyncAt: sync?.finishedAt.toISOString() ?? null,
      status,
      stale: isStale(seenAt, now),
      note: sync?.error ?? null,
    };
  });

  return {
    events: rows.map((row) => ({
      id: row.id,
      source: row.source as NewsSourceId,
      title: row.title,
      currency: row.currency === "USD" ? "USD" : "EUR",
      impact: "HIGH",
      eventAt: row.eventAt.toISOString(),
      previous: row.previous,
      forecast: row.forecast,
      actual: row.actual,
      sourceUrl: row.sourceUrl,
      lastSeenAt: row.lastSeenAt.toISOString(),
    })),
    sources,
    generatedAt: now.toISOString(),
  };
}

/** Small read used by the dashboard overview card. */
export async function getUpcomingNews(limit = 4, now = new Date()): Promise<NewsFeedEvent[]> {
  const feed = await getNewsFeed({ now, limit, windowDays: 14 });
  const threshold = now.getTime() - 6 * 60 * 60_000;
  return feed.events.filter((event) => Date.parse(event.eventAt) >= threshold).slice(0, limit);
}

export async function getNewsSources(): Promise<NewsFeedSource[]> {
  const feed = await getNewsFeed({ limit: 1 });
  return feed.sources;
}
