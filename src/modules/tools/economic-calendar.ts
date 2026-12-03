import "server-only";
import { createHash } from "node:crypto";

/**
 * Economic calendar adapter — Finnhub is the first provider implementation.
 *
 * Provider contract (verified against Finnhub's official docs, 2026-12):
 * GET https://finnhub.io/api/v1/calendar/economic?from=YYYY-MM-DD&to=YYYY-MM-DD
 * Auth: `X-Finnhub-Token` request header. Response: { economicCalendar: [...] }
 * with country, event, impact (1 low / 2 medium / 3 high), datetime,
 * estimateValue, prevValue, actualValue. The adapter maps and sanitizes
 * defensively — external data is never trusted as-is, and missing fields stay
 * missing (nothing is invented). The API key is server-only.
 *
 * Cache: per-range in-memory cache (60-minute TTL, per Finnhub's free-tier
 * usage terms) with stale-while-error: a provider failure serves the last
 * good payload flagged `stale` instead of showing fabricated events.
 */

const FINNHUB_BASE = "https://finnhub.io/api/v1";
const CACHE_TTL_MS = 60 * 60_000;

export type CalendarImpact = "LOW" | "MEDIUM" | "HIGH";

export interface NormalizedCalendarEvent {
  id: string;
  title: string;
  country: string;
  currency: string;
  /** ISO instant of the release. */
  datetime: string;
  impact: CalendarImpact | null;
  previous: number | null;
  forecast: number | null;
  actual: number | null;
  source: string;
  fetchedAt: string;
}

export interface CalendarFetchResult {
  ok: boolean;
  /** True when served from cache past its TTL after a provider error. */
  stale: boolean;
  events: NormalizedCalendarEvent[];
  fetchedAt: string;
  source: string;
  error?: string;
}

export interface EconomicCalendarProvider {
  readonly id: string;
  isConfigured(): boolean;
  fetchEvents(params: { from: string; to: string }): Promise<CalendarFetchResult>;
}

/** ISO currency codes for the countries major calendars report on. Static reference data, not market data. */
const COUNTRY_CURRENCY: Record<string, string> = {
  US: "USD", "United States": "USD", euro_area: "EUR", "Euro Area": "EUR", EU: "EUR",
  GB: "GBP", "United Kingdom": "GBP", JP: "JPY", Japan: "JPY", AU: "AUD", Australia: "AUD",
  CA: "CAD", Canada: "CAD", CH: "CHF", Switzerland: "CHF", NZ: "NZD", "New Zealand": "NZD",
  CN: "CNY", China: "CNY", DE: "EUR", Germany: "EUR", FR: "EUR", France: "EUR",
  ZA: "ZAR", "South Africa": "ZAR", KE: "KES", Kenya: "KES", GH: "GHS", Ghana: "GHS", NG: "NGN", Nigeria: "NGN",
};

function normalizeImpact(raw: unknown): CalendarImpact | null {
  const value = typeof raw === "string" ? raw.toUpperCase() : raw;
  if (value === 3 || value === "3" || value === "HIGH") return "HIGH";
  if (value === 2 || value === "2" || value === "MEDIUM") return "MEDIUM";
  if (value === 1 || value === "1" || value === "LOW") return "LOW";
  return null;
}

function sanitizeText(raw: unknown, maxLength = 120): string {
  if (typeof raw !== "string") return "";
  // Strip anything that could carry markup or control characters.
  return raw.replace(/[<>[\]{}\\]/g, "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function sanitizeNumber(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && raw.trim() !== "" && Number.isFinite(Number(raw))) return Number(raw);
  return null;
}

function normalizeEvent(raw: Record<string, unknown>, fetchedAt: string): NormalizedCalendarEvent | null {
  const title = sanitizeText(raw.event ?? raw.eventName);
  const datetime = typeof raw.datetime === "string" ? raw.datetime.slice(0, 40) : "";
  if (!title || !datetime) return null;
  const country = sanitizeText(raw.country, 40);
  const datetimeMs = Date.parse(datetime);
  if (Number.isNaN(datetimeMs)) return null;
  const idSource = `${country}|${title}|${datetime}`;
  return {
    id: createHash("sha256").update(idSource).digest("hex").slice(0, 24),
    title,
    country,
    currency: sanitizeText(raw.currency, 3).toUpperCase() || (COUNTRY_CURRENCY[country] ?? "—"),
    datetime: new Date(datetimeMs).toISOString(),
    impact: normalizeImpact(raw.impact),
    previous: sanitizeNumber(raw.prevValue),
    forecast: sanitizeNumber(raw.estimateValue),
    actual: sanitizeNumber(raw.actualValue),
    source: "Finnhub",
    fetchedAt,
  };
}

interface CacheEntry {
  events: NormalizedCalendarEvent[];
  fetchedAt: string;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();

function cacheKey(from: string, to: string): string {
  return `${from}::${to}`;
}

export class FinnhubCalendarProvider implements EconomicCalendarProvider {
  readonly id = "finnhub";
  private apiKey: string | null;
  private cacheTtlMs: number;

  constructor(apiKey?: string | null, cacheTtlMs = CACHE_TTL_MS) {
    this.apiKey = apiKey ?? process.env.FINNHUB_API_KEY ?? null;
    this.cacheTtlMs = cacheTtlMs;
  }

  isConfigured(): boolean {
    return this.apiKey !== null && this.apiKey.length > 8;
  }

  async fetchEvents(params: { from: string; to: string }): Promise<CalendarFetchResult> {
    const key = cacheKey(params.from, params.to);
    const cached = cache.get(key);
    const now = Date.now();

    if (!this.isConfigured()) {
      return {
        ok: false,
        stale: false,
        events: [],
        fetchedAt: new Date().toISOString(),
        source: this.id,
        error: "not_configured",
      };
    }

    if (cached && cached.expiresAt > now) {
      return {
        ok: true,
        stale: false,
        events: cached.events,
        fetchedAt: cached.fetchedAt,
        source: this.id,
      };
    }

    try {
      const url = `${FINNHUB_BASE}/calendar/economic?from=${encodeURIComponent(params.from)}&to=${encodeURIComponent(params.to)}`;
      const response = await fetch(url, {
        headers: { "X-Finnhub-Token": this.apiKey! },
        signal: AbortSignal.timeout(10_000),
      });

      if (response.status === 429) {
        return this.staleOrError(key, cached, "rate_limited", now);
      }
      if (!response.ok) {
        return this.staleOrError(key, cached, `provider_error_${response.status}`, now);
      }

      const payload = (await response.json().catch(() => null)) as { economicCalendar?: unknown[] } | null;
      const rawEvents = Array.isArray(payload?.economicCalendar) ? payload!.economicCalendar! : [];
      const fetchedAt = new Date(now).toISOString();
      const events = rawEvents
        .filter((item): item is Record<string, unknown> => item !== null && typeof item === "object")
        .map((item) => normalizeEvent(item, fetchedAt))
        .filter((event): event is NormalizedCalendarEvent => event !== null)
        .sort((a, b) => Date.parse(a.datetime) - Date.parse(b.datetime));

      cache.set(key, { events, fetchedAt, expiresAt: now + this.cacheTtlMs });
      return { ok: true, stale: false, events, fetchedAt, source: this.id };
    } catch {
      return this.staleOrError(key, cached, "provider_unreachable", now);
    }
  }

  private staleOrError(
    key: string,
    cached: CacheEntry | undefined,
    error: string,
    now: number,
  ): CalendarFetchResult {
    if (cached) {
      return {
        ok: true,
        stale: true,
        events: cached.events,
        fetchedAt: cached.fetchedAt,
        source: this.id,
        error,
      };
    }
    return {
      ok: false,
      stale: false,
      events: [],
      fetchedAt: new Date(now).toISOString(),
      source: this.id,
      error,
    };
  }
}

export function getCalendarProvider(): FinnhubCalendarProvider {
  return new FinnhubCalendarProvider();
}

// ---------------------------------------------------------------------------
// Filtering (server-side, provider-agnostic)
// ---------------------------------------------------------------------------

export interface CalendarFilters {
  from: string;
  to: string;
  currency?: string;
  impact?: CalendarImpact;
  search?: string;
}

export function filterEvents(events: NormalizedCalendarEvent[], filters: CalendarFilters): NormalizedCalendarEvent[] {
  const search = filters.search?.trim().toLowerCase();
  return events.filter((event) => {
    if (filters.currency && event.currency !== filters.currency.toUpperCase()) return false;
    if (filters.impact && event.impact !== filters.impact) return false;
    if (search && !event.title.toLowerCase().includes(search)) return false;
    return true;
  });
}

export function isValidDateString(value: string | null | undefined): value is string {
  if (!value) return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

export const CALENDAR_TERMS_NOTE =
  "Economic calendar data is fetched server-side from Finnhub, cached for 60 minutes in line with the provider's usage terms, and shown with its source and fetch time. Times are displayed in the timezone you select.";
