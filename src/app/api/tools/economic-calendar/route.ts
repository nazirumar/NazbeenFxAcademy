import { NextResponse } from "next/server";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { CALENDAR_TERMS_NOTE, filterEvents, getCalendarProvider, isValidDateString, type CalendarImpact } from "@/modules/tools/economic-calendar";

/**
 * GET /api/tools/economic-calendar?from&to&currency&impact&q
 * Provider credentials stay server-side; responses are cached (60 min per
 * provider terms) and rate-limited. Errors are generic — no stack traces.
 */
export async function GET(request: Request): Promise<Response> {
  const limiter = await rateLimit("calendar:fetch", API_RATE_LIMITS.toolsCalendar);
  if (!limiter.allowed) {
    return NextResponse.json(
      { ok: false, error: { code: "RATE_LIMITED", message: "Calendar requests are rate-limited — try again shortly." } },
      { status: 429 },
    );
  }

  const url = new URL(request.url);
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";
  if (!isValidDateString(from) || !isValidDateString(to) || Date.parse(to) < Date.parse(from)) {
    return NextResponse.json(
      { ok: false, error: { code: "VALIDATION", message: "A valid from/to date range (YYYY-MM-DD, to ≥ from) is required." } },
      { status: 400 },
    );
  }
  const currency = url.searchParams.get("currency") ?? undefined;
  const impactParam = url.searchParams.get("impact")?.toUpperCase();
  const impact = impactParam === "HIGH" || impactParam === "MEDIUM" || impactParam === "LOW" ? (impactParam as CalendarImpact) : undefined;
  const search = url.searchParams.get("q") ?? undefined;

  const provider = getCalendarProvider();
  if (!provider.isConfigured()) {
    return NextResponse.json({
      ok: true,
      configured: false,
      stale: false,
      events: [],
      source: provider.id,
      fetchedAt: new Date().toISOString(),
      note: "Economic calendar data has not been connected in this environment — no provider credentials are configured. No events are invented; the rest of the academy works without it.",
      terms: CALENDAR_TERMS_NOTE,
    });
  }

  const result = await provider.fetchEvents({ from, to });
  if (!result.ok) {
    // Generic errors only — provider internals are never leaked.
    return NextResponse.json(
      { ok: false, error: { code: "PROVIDER_ERROR", message: "The calendar provider is unavailable right now — try again later." } },
      { status: 502 },
    );
  }

  const events = filterEvents(result.events, { from, to, currency, impact, search });
  return NextResponse.json({
    ok: true,
    configured: true,
    stale: result.stale,
    events,
    source: result.source,
    fetchedAt: result.fetchedAt,
    terms: CALENDAR_TERMS_NOTE,
  });
}
