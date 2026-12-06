import "server-only";
import { sanitizeCandles, type Candle } from "@/modules/market-practice/engine";

/**
 * Historical EUR/USD candles for practice drills.
 *
 * Source: Yahoo Finance's public chart endpoint for `EURUSD=X`. These are
 * indicative interbank-style rates, not broker execution prices — the UI says
 * so prominently. Requests are cached in-process for ten minutes so repeated
 * drill creation cannot hammer the upstream service.
 */

export const MARKET_DATA_SOURCE = "yahoo";
export const MARKET_DATA_LABEL = "Yahoo Finance · EURUSD=X indicative rates";
export const MARKET_DATA_DISCLAIMER =
  "Historical EUR/USD bars from Yahoo Finance's public chart endpoint. They are indicative rates, not broker execution prices, and may differ from the venue where you would trade. Practice results never represent real trading.";

const CACHE_TTL_MS = 10 * 60_000;
const cache = new Map<string, { at: number; candles: Candle[] }>();

export interface CandleRequest {
  interval?: "1h" | "15m" | "1d";
  /** How many trailing bars to keep. */
  count?: number;
}

function yahooUrl(interval: string): string {
  return `https://query1.finance.yahoo.com/v8/finance/chart/EURUSD=X?interval=${interval}&range=${
    interval === "1d" ? "1y" : interval === "15m" ? "1mo" : "3mo"
  }`;
}

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      timestamp?: number[];
      indicators?: { quote?: Array<{ open?: Array<number | null>; high?: Array<number | null>; low?: Array<number | null>; close?: Array<number | null> }> };
    }>;
    error?: { description?: string } | null;
  };
}

export function normalizeYahooSeries(payload: unknown): Candle[] {
  const body = payload as YahooChartResponse;
  const result = body?.chart?.result?.[0];
  const quote = result?.indicators?.quote?.[0];
  const timestamps = result?.timestamp ?? [];
  if (!quote || !Array.isArray(timestamps)) return [];

  const raw: Candle[] = [];
  for (let index = 0; index < timestamps.length; index += 1) {
    const o = quote.open?.[index];
    const h = quote.high?.[index];
    const l = quote.low?.[index];
    const c = quote.close?.[index];
    const timestamp = timestamps[index];
    if (
      typeof o !== "number" ||
      typeof h !== "number" ||
      typeof l !== "number" ||
      typeof c !== "number" ||
      typeof timestamp !== "number" ||
      !Number.isFinite(o) ||
      !Number.isFinite(h) ||
      !Number.isFinite(l) ||
      !Number.isFinite(c)
    ) {
      continue;
    }
    raw.push({ t: new Date(timestamp * 1000).toISOString(), o, h, l, c });
  }
  return sanitizeCandles(raw);
}

export async function fetchEurUsdCandles(request: CandleRequest = {}): Promise<
  { ok: true; candles: Candle[]; source: string; fetchedAt: string } | { ok: false; message: string }
> {
  const interval = request.interval ?? "1h";
  const count = Math.min(Math.max(request.count ?? 360, 60), 1_500);
  const key = `${interval}:${count}`;

  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return { ok: true, candles: cached.candles, source: MARKET_DATA_LABEL, fetchedAt: new Date(cached.at).toISOString() };
  }

  try {
    const response = await fetch(yahooUrl(interval), {
      headers: {
        accept: "application/json",
        "user-agent": "Mozilla/5.0 (compatible; NazbeenAcademy/1.0; +https://nazbeen.example)",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      return { ok: false, message: `The candle source responded with HTTP ${response.status}.` };
    }
    const candles = normalizeYahooSeries(await response.json()).slice(-count);
    if (candles.length < 80) {
      return { ok: false, message: "The candle source returned too few usable bars for a drill." };
    }
    cache.set(key, { at: Date.now(), candles });
    return { ok: true, candles, source: MARKET_DATA_LABEL, fetchedAt: new Date().toISOString() };
  } catch {
    return { ok: false, message: "The candle source could not be reached. Try again shortly." };
  }
}
