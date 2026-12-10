import { NextResponse } from "next/server";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { getNewsFeed } from "@/modules/news/store";
import type { NewsFeedResponse } from "@/modules/news/types";

/**
 * GET /api/tools/economic-news?currency=EUR|USD&days=1..45
 *
 * Public read of the stored high-impact EUR/USD feed. The upstream calendars are
 * only ever read by the browser scraper; this route never contacts them. Each
 * response states when the feed was generated and how stale each source is.
 */
export async function GET(request: Request): Promise<Response> {
  const limiter = await rateLimit("news:feed", API_RATE_LIMITS.toolsNews);
  if (!limiter.allowed) {
    const body: NewsFeedResponse = {
      ok: false,
      events: [],
      sources: [],
      generatedAt: new Date().toISOString(),
      error: { code: "RATE_LIMITED", message: "News requests are rate-limited — try again shortly." },
    };
    return NextResponse.json(body, { status: 429 });
  }

  const url = new URL(request.url);
  const currencyParam = url.searchParams.get("currency")?.toUpperCase();
  const currency = currencyParam === "EUR" || currencyParam === "USD" ? currencyParam : undefined;
  const daysParam = Number(url.searchParams.get("days") ?? "14");
  const windowDays = Number.isFinite(daysParam) ? daysParam : 14;

  try {
    const feed = await getNewsFeed({ currency, windowDays });
    const anySeen = feed.sources.some((source) => source.lastSeenAt !== null);
    const body: NewsFeedResponse = {
      ok: true,
      events: feed.events,
      sources: feed.sources,
      generatedAt: feed.generatedAt,
      note: anySeen
        ? "Stored from the MyFXBook and ForexFactory calendars by a browser scraper. Only higher-impact EUR and USD events are kept; times are UTC."
        : "No high-impact EUR/USD events have been stored yet. Run `npm run news:scrape` to collect them with the browser scraper.",
    };
    return NextResponse.json(body, {
      headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=300" },
    });
  } catch {
    const body: NewsFeedResponse = {
      ok: false,
      events: [],
      sources: [],
      generatedAt: new Date().toISOString(),
      error: { code: "UNAVAILABLE", message: "The news store is unavailable right now — try again later." },
    };
    return NextResponse.json(body, { status: 503 });
  }
}
