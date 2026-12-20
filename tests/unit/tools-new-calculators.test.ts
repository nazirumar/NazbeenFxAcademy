import { describe, expect, it } from "vitest";
import { convertCurrency } from "@/modules/tools/currency-converter";
import { calculateGainLoss } from "@/modules/tools/gain-loss";
import { calculatePivotPoints } from "@/modules/tools/pivot-points";
import { calculateCorrelation } from "@/modules/tools/correlation";
import { calculateRiskSentiment } from "@/modules/tools/risk-sentiment";

describe("currency converter", () => {
  it("converts using the user-supplied rate only", () => {
    const out = convertCurrency({ amount: 100, fromCurrency: "USD", toCurrency: "NGN", rate: 1500 });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.result.convertedAmount).toBe(150000);
    expect(out.result.inverseRate).toBeCloseTo(0.0006666667, 8);
  });

  it("rejects invalid rate", () => {
    const out = convertCurrency({ amount: 100, fromCurrency: "USD", toCurrency: "NGN", rate: 0 });
    expect(out.ok).toBe(false);
  });
});

describe("gain/loss percentage calculator", () => {
  it("calculates gain", () => {
    const out = calculateGainLoss({ startingValue: 1000, endingValue: 1250 });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.result.difference).toBe(250);
    expect(out.result.percentChange).toBe(25);
    expect(out.result.outcome).toBe("GAIN");
  });

  it("calculates loss and breakeven", () => {
    const loss = calculateGainLoss({ startingValue: 200, endingValue: 150 });
    expect(loss.ok && loss.result.percentChange).toBe(-25);
    const even = calculateGainLoss({ startingValue: 200, endingValue: 200 });
    expect(even.ok && even.result.outcome).toBe("BREAKEVEN");
  });
});

describe("pivot point calculator", () => {
  it("calculates classic floor pivots", () => {
    const out = calculatePivotPoints({ high: 1.2, low: 1.1, close: 1.15 });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.result.pivot).toBeCloseTo(1.15, 8);
    expect(out.result.r1).toBeCloseTo(1.2, 8);
    expect(out.result.s1).toBeCloseTo(1.1, 8);
    expect(out.result.r2).toBeCloseTo(1.25, 8);
    expect(out.result.s2).toBeCloseTo(1.05, 8);
  });

  it("rejects close outside range", () => {
    const out = calculatePivotPoints({ high: 1.2, low: 1.1, close: 1.3 });
    expect(out.ok).toBe(false);
  });
});

describe("correlation calculator", () => {
  it("returns +1 for perfectly aligned series", () => {
    const out = calculateCorrelation({ labelA: "A", labelB: "B", seriesA: "1,2,3,4,5", seriesB: "2,4,6,8,10" });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.result.correlation).toBeCloseTo(1, 6);
  });

  it("returns -1 for perfectly inverse series", () => {
    const out = calculateCorrelation({ labelA: "A", labelB: "B", seriesA: "1,2,3,4", seriesB: "4,3,2,1" });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.result.correlation).toBeCloseTo(-1, 6);
  });

  it("rejects mismatched lengths", () => {
    const out = calculateCorrelation({ labelA: "A", labelB: "B", seriesA: "1,2,3", seriesB: "1,2" });
    expect(out.ok).toBe(false);
  });
});

describe("risk-on/risk-off meter", () => {
  it("scores risk-on selections", () => {
    const out = calculateRiskSentiment({
      equities: "RISK_ON",
      highYieldVsBonds: "RISK_ON",
      usdSafeHaven: "RISK_ON",
      yenSafeHaven: "RISK_ON",
      gold: "NEUTRAL",
      volatility: "RISK_ON",
      oilGrowth: "UNKNOWN",
      emergingMarkets: "RISK_ON",
    });
    expect(out.label).toBe("RISK_ON");
    expect(out.knownCount).toBe(7);
    expect(out.score).toBeGreaterThan(0);
  });

  it("returns insufficient input when too few indicators selected", () => {
    const out = calculateRiskSentiment({
      equities: "RISK_ON",
      highYieldVsBonds: "UNKNOWN",
      usdSafeHaven: "UNKNOWN",
      yenSafeHaven: "UNKNOWN",
      gold: "UNKNOWN",
      volatility: "UNKNOWN",
      oilGrowth: "UNKNOWN",
      emergingMarkets: "RISK_OFF",
    });
    expect(out.label).toBe("INSUFFICIENT_INPUT");
  });
});
