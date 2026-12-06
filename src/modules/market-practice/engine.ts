/**
 * Shared candle shapes and pure practice math.
 *
 * These helpers are intentionally dependency-free so they can be unit-tested
 * and reused by both the server service and the client chart. Nothing here
 * touches the network or the database.
 */

export interface Candle {
  /** ISO-8601 UTC timestamp of the bar open. */
  t: string;
  o: number;
  h: number;
  l: number;
  c: number;
}

export type PracticeDirection = "LONG" | "SHORT";
export type PredictionDirection = "UP" | "DOWN";

/** EUR/USD pip size. Kept explicit so the math never assumes a 4-digit quote. */
export const EURUSD_PIP = 0.0001;
/** One standard lot = 100,000 base units. */
export const LOT_UNITS = 100_000;
/** Practice account starts at 10,000.00 (stored in cents). */
export const DEFAULT_BALANCE_CENTS = 1_000_000;

export function isValidCandle(value: unknown): value is Candle {
  if (typeof value !== "object" || value === null) return false;
  const candle = value as Record<string, unknown>;
  const numbers = [candle.o, candle.h, candle.l, candle.c];
  if (!numbers.every((n) => typeof n === "number" && Number.isFinite(n) && n > 0)) return false;
  if (typeof candle.t !== "string" || !Number.isFinite(Date.parse(candle.t))) return false;
  const { o, h, l, c } = candle as unknown as Candle;
  return h >= Math.max(o, c) && l <= Math.min(o, c) && h > l;
}

/** Keep only well-formed bars and drop duplicate timestamps. */
export function sanitizeCandles(values: unknown): Candle[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const candles: Candle[] = [];
  for (const value of values) {
    if (!isValidCandle(value)) continue;
    if (seen.has(value.t)) continue;
    seen.add(value.t);
    candles.push({ t: value.t, o: value.o, h: value.h, l: value.l, c: value.c });
  }
  return candles.sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
}

/**
 * Profit/loss in integer cents for a closed practice trade.
 * Long profits when price rises; short profits when it falls.
 */
export function pnlCents(direction: PracticeDirection, entry: number, exit: number, lots: number): number {
  const delta = direction === "LONG" ? exit - entry : entry - exit;
  return Math.round(delta * LOT_UNITS * lots * 100);
}

/** Convert a pip distance to a price offset (always positive). */
export function pipsToPrice(pips: number): number {
  return Math.abs(pips) * EURUSD_PIP;
}

export interface OpenTradeLike {
  direction: PracticeDirection;
  entryPrice: number;
  stopPrice: number | null;
  targetPrice: number | null;
}

export interface BarExit {
  reason: "STOP" | "TARGET";
  price: number;
}

/**
 * Resolve whether a bar closes a trade. When a single bar spans both the stop
 * and the target, the stop is assumed to fill first — the conservative choice,
 * since bar data cannot tell us the intrabar order.
 */
export function resolveBarExit(trade: OpenTradeLike, candle: Candle): BarExit | null {
  const stopHit =
    trade.stopPrice !== null &&
    (trade.direction === "LONG" ? candle.l <= trade.stopPrice : candle.h >= trade.stopPrice);
  const targetHit =
    trade.targetPrice !== null &&
    (trade.direction === "LONG" ? candle.h >= trade.targetPrice : candle.l <= trade.targetPrice);

  if (stopHit && trade.stopPrice !== null) return { reason: "STOP", price: trade.stopPrice };
  if (targetHit && trade.targetPrice !== null) return { reason: "TARGET", price: trade.targetPrice };
  return null;
}

/** Resolve a Market Lab prediction against the next bar's close. */
export function resolvePrediction(
  direction: PredictionDirection,
  entryClose: number,
  nextClose: number,
): { outcome: "CORRECT" | "INCORRECT" | "FLAT"; delta: number } {
  const delta = nextClose - entryClose;
  if (delta === 0) return { outcome: "FLAT", delta };
  const movedUp = delta > 0;
  return { outcome: (direction === "UP") === movedUp ? "CORRECT" : "INCORRECT", delta };
}

/** Validate a lot size against the practice bounds (0.01–10.00 in 0.01 steps). */
export function isValidLots(lots: number): boolean {
  if (!Number.isFinite(lots) || lots < 0.01 || lots > 10) return false;
  const cents = lots * 100;
  return Math.abs(cents - Math.round(cents)) < 1e-6;
}

/** Guard against reasons that would let a learner "step" past the snapshot. */
export function canRevealNext(cursor: number, total: number): boolean {
  return cursor >= 0 && cursor < total - 1;
}
