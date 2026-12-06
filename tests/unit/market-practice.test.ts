import { describe, expect, it } from "vitest";
import {
  canRevealNext,
  isValidCandle,
  isValidLots,
  pipsToPrice,
  pnlCents,
  resolveBarExit,
  resolvePrediction,
  sanitizeCandles,
  type Candle,
} from "@/modules/market-practice/engine";

function candle(t: string, o: number, h: number, l: number, c: number): Candle {
  return { t, o, h, l, c };
}

describe("candle validation", () => {
  it("rejects malformed bars", () => {
    expect(isValidCandle({ t: "2026-01-01T00:00:00Z", o: 1, h: 1, l: 1, c: 1 })).toBe(false); // h == l
    expect(isValidCandle({ t: "nope", o: 1, h: 2, l: 0.5, c: 1.5 })).toBe(false);
    expect(isValidCandle({ t: "2026-01-01T00:00:00Z", o: -1, h: 2, l: 0.5, c: 1.5 })).toBe(false);
    expect(isValidCandle({ t: "2026-01-01T00:00:00Z", o: 1, h: 2, l: 0.5, c: 1.5 })).toBe(true);
  });

  it("sanitises, de-duplicates and sorts by time", () => {
    const bars = sanitizeCandles([
      candle("2026-01-01T02:00:00Z", 1, 2, 0.5, 1.5),
      { t: "bad", o: 1, h: 1, l: 1, c: 1 },
      candle("2026-01-01T00:00:00Z", 1, 2, 0.5, 1.5),
      candle("2026-01-01T02:00:00Z", 9, 9, 9, 9), // duplicate timestamp
      "garbage",
    ]);
    expect(bars.map((bar) => bar.t)).toEqual(["2026-01-01T00:00:00Z", "2026-01-01T02:00:00Z"]);
    expect(bars[1]?.o).toBe(1);
  });
});

describe("money math (integer cents)", () => {
  it("computes long and short P&L in cents", () => {
    expect(pnlCents("LONG", 1.1, 1.101, 1)).toBe(10_000); // +$100
    expect(pnlCents("SHORT", 1.1, 1.099, 0.5)).toBe(5_000); // +$50
    expect(pnlCents("LONG", 1.1, 1.099, 1)).toBe(-10_000);
  });

  it("converts pips to a positive price offset", () => {
    expect(pipsToPrice(20)).toBeCloseTo(0.002, 8);
    expect(pipsToPrice(-5)).toBeCloseTo(0.0005, 8);
  });
});

describe("bar exits", () => {
  const long = { direction: "LONG" as const, entryPrice: 1.1, stopPrice: 1.098, targetPrice: 1.104 };
  const short = { direction: "SHORT" as const, entryPrice: 1.1, stopPrice: 1.102, targetPrice: 1.096 };

  it("fills the stop before the target when a bar spans both", () => {
    const both = candle("2026-01-01T00:00:00Z", 1.1, 1.105, 1.097, 1.101);
    expect(resolveBarExit(long, both)).toEqual({ reason: "STOP", price: 1.098 });
    expect(resolveBarExit(short, both)).toEqual({ reason: "STOP", price: 1.102 });
  });

  it("resolves a clean target hit", () => {
    const up = candle("2026-01-01T00:00:00Z", 1.1, 1.105, 1.099, 1.1045);
    expect(resolveBarExit(long, up)).toEqual({ reason: "TARGET", price: 1.104 });
  });

  it("returns null when neither level is touched", () => {
    const inside = candle("2026-01-01T00:00:00Z", 1.1, 1.1015, 1.0985, 1.1);
    expect(resolveBarExit(long, inside)).toBeNull();
    expect(resolveBarExit(short, inside)).toBeNull();
  });
});

describe("prediction resolution", () => {
  it("scores up and down calls", () => {
    expect(resolvePrediction("UP", 1.1, 1.101).outcome).toBe("CORRECT");
    expect(resolvePrediction("UP", 1.1, 1.099).outcome).toBe("INCORRECT");
    expect(resolvePrediction("DOWN", 1.1, 1.099).outcome).toBe("CORRECT");
    expect(resolvePrediction("DOWN", 1.1, 1.101).outcome).toBe("INCORRECT");
  });

  it("marks an unchanged close as flat", () => {
    expect(resolvePrediction("UP", 1.1, 1.1).outcome).toBe("FLAT");
  });
});

describe("lot and cursor guards", () => {
  it("accepts valid lot steps without float drift", () => {
    expect(isValidLots(0.01)).toBe(true);
    expect(isValidLots(0.07)).toBe(true);
    expect(isValidLots(1.25)).toBe(true);
    expect(isValidLots(10)).toBe(true);
  });

  it("rejects out-of-range or non-step lot sizes", () => {
    expect(isValidLots(0)).toBe(false);
    expect(isValidLots(10.01)).toBe(false);
    expect(isValidLots(0.015)).toBe(false);
    expect(isValidLots(Number.NaN)).toBe(false);
  });

  it("never reveals past the last bar", () => {
    expect(canRevealNext(0, 10)).toBe(true);
    expect(canRevealNext(8, 10)).toBe(true);
    expect(canRevealNext(9, 10)).toBe(false);
    expect(canRevealNext(10, 10)).toBe(false);
    expect(canRevealNext(-1, 10)).toBe(false);
  });
});
