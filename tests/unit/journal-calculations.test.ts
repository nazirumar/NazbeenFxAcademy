import { describe, expect, it } from "vitest";
import {
  computeTradeResult,
  canTransition,
  currencyDecimals,
  formatMinor,
  fromMinorUnits,
  toMinorUnits,
  validateCloseConsistency,
} from "@/modules/journal/trade-calculations";

const calc = (overrides: Partial<Parameters<typeof computeTradeResult>[0]> = {}) =>
  computeTradeResult({
    symbol: "EURUSD",
    instrumentCategory: "FX_MAJOR",
    direction: "BUY",
    accountCurrency: "USD",
    entryPrice: "1.1000",
    lotSize: "1",
    ...overrides,
  } as Parameters<typeof computeTradeResult>[0]);

describe("minor-unit money helpers", () => {
  it("converts major units to minor units with ROUND_HALF_UP", () => {
    expect(toMinorUnits("100.005", "USD")).toBe(10001n);
    expect(toMinorUnits(10.1, "USD")).toBe(1010n);
    expect(toMinorUnits("1000", "JPY")).toBe(1000n); // JPY has 0 decimals
    expect(currencyDecimals("JPY")).toBe(0);
    expect(currencyDecimals("KRW")).toBe(0);
    expect(currencyDecimals("KWD")).toBe(3);
    expect(currencyDecimals("ZZZ")).toBe(2); // documented fallback for unknown codes
    expect(fromMinorUnits(12345n, "USD").toString()).toBe("123.45");
  });

  it("formats null results as an em dash (never fabricated)", () => {
    expect(formatMinor(null, "USD")).toBe("—");
    expect(formatMinor(-250n, "USD")).toBe("-2.50");
  });
});

describe("trade calculations — BUY", () => {
  it("computes a BUY profit (100 pips × $10, 1 lot)", () => {
    const outcome = calc({ exitPrice: "1.1100" });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.positionUnits).toBe(100000n);
    expect(outcome.result.pipMovement).toBe("100.0");
    expect(outcome.result.grossPnlMinor).toBe(100000n); // $1,000.00
    expect(outcome.result.totalCostsMinor).toBe(0n);
    expect(outcome.result.netPnlMinor).toBe(100000n);
    expect(outcome.result.pnlMethod).toBe("JOURNAL_CALCULATED");
  });

  it("computes a BUY loss (50 pips down)", () => {
    const outcome = calc({ exitPrice: "1.0950" });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.grossPnlMinor).toBe(-50000n);
    expect(outcome.result.netPnlMinor).toBe(-50000n);
  });

  it("deducts commission, swap and fees from the net result", () => {
    const outcome = calc({ exitPrice: "1.1100", commissionMinor: 700n, swapMinor: 120n, feesMinor: 30n });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.totalCostsMinor).toBe(850n);
    expect(outcome.result.netPnlMinor).toBe(99150n); // 100000 − 850
  });

  it("computes the R-multiple against planned risk (decimal-safe)", () => {
    const outcome = calc({ exitPrice: "1.0950", plannedRiskMinor: 50000n });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.rMultiple).toBe("-1.0000");
    expect(outcome.result.realizedRiskMinor).toBe(50000n); // |−500| in minor? no: |−50000| minor = $500
  });

  it("sets realized risk to planned risk for winners", () => {
    const outcome = calc({ exitPrice: "1.1100", plannedRiskMinor: 50000n });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.rMultiple).toBe("2.0000");
    expect(outcome.result.realizedRiskMinor).toBe(50000n);
  });

  it("respects a configurable contract size (mini-lot units)", () => {
    const outcome = calc({ exitPrice: "1.1050", contractSize: "10000" });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.positionUnits).toBe(10000n);
    expect(outcome.result.grossPnlMinor).toBe(5000n); // 50 pips × $1/pip = $50
  });

  it("handles JPY-pair conventions (pip 0.01)", () => {
    const outcome = calc({
      symbol: "USDJPY",
      instrumentCategory: "JPY_QUOTE",
      entryPrice: "150.00",
      exitPrice: "150.50",
      conversionRate: "0.0066",
      accountCurrency: "USD",
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.pipMovement).toBe("50.0");
    // Gross quote = 0.5 × 100000 = 50000 JPY × 0.0066 = 330 USD.
    expect(outcome.result.grossPnlMinor).toBe(33000n);
  });

  it("requires a user-supplied conversion rate for NGN accounts (never invents)", () => {
    const outcome = calc({ accountCurrency: "NGN", exitPrice: "1.1100" });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toContain("USD→NGN");
  });

  it("converts with the supplied rate and echoes it", () => {
    const outcome = calc({ accountCurrency: "NGN", exitPrice: "1.1100", conversionRate: "1500" });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.grossPnlMinor).toBe(150000000n); // $1,000 × 1500 = ₦1,500,000 → minor
    expect(outcome.result.usedConversionRate).toBe("1500");
  });

  it("fails for an unknown instrument (missing specifications)", () => {
    const outcome = calc({ symbol: "NOPEUSD", exitPrice: "1.1100" });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.error).toContain("Unknown instrument");
  });

  it("supports gold with metal specifications", () => {
    const outcome = calc({
      symbol: "XAUUSD",
      instrumentCategory: "METAL",
      entryPrice: "2400.00",
      exitPrice: "2401.00",
      lotSize: "1",
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    // 1.00 price move × 100 oz = $100 → 10000 minor.
    expect(outcome.result.grossPnlMinor).toBe(10000n);
    expect(outcome.result.pipMovement).toBe("10.0"); // 1.00 / 0.1
  });

  it("returns null money for a trade without an exit (open trade)", () => {
    const outcome = calc({});
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.netPnlMinor).toBeNull();
    expect(outcome.result.grossPnlMinor).toBeNull();
    expect(outcome.result.rMultiple).toBeNull();
  });
});

describe("trade calculations — SELL", () => {
  it("computes a SELL profit (entry above exit)", () => {
    const outcome = calc({ direction: "SELL", entryPrice: "1.1100", exitPrice: "1.1000" });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.grossPnlMinor).toBe(100000n);
  });

  it("computes a SELL loss (exit above entry)", () => {
    const outcome = calc({ direction: "SELL", entryPrice: "1.1000", exitPrice: "1.1020" });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.grossPnlMinor).toBe(-20000n);
    expect(outcome.result.netPnlMinor).toBe(-20000n);
  });

  it("deducts costs from a SELL loss", () => {
    const outcome = calc({ direction: "SELL", entryPrice: "1.1000", exitPrice: "1.1020", commissionMinor: 500n });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.netPnlMinor).toBe(-20500n);
  });
});

describe("manual results", () => {
  it("records a manual net result with MANUAL_ENTRY and never recomputes", () => {
    const outcome = calc({ exitPrice: "1.1100", manualNetPnlMinor: 12345n });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.pnlMethod).toBe("MANUAL_ENTRY");
    expect(outcome.result.netPnlMinor).toBe(12345n);
    expect(outcome.result.grossPnlMinor).toBeNull();
  });

  it("computes costs against a manual gross result", () => {
    const outcome = calc({ grossPnlMinorManual: 100000n, commissionMinor: 700n });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.pnlMethod).toBe("MANUAL_ENTRY");
    expect(outcome.result.grossPnlMinor).toBe(100000n);
    expect(outcome.result.netPnlMinor).toBe(99300n);
  });

  it("rejects supplying both manual net and manual gross", () => {
    const outcome = calc({ manualNetPnlMinor: 1n, grossPnlMinorManual: 2n });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.error).toContain("not both");
  });

  it("does not require a conversion rate for manual results", () => {
    const outcome = calc({ accountCurrency: "NGN", manualNetPnlMinor: 50000n });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.netPnlMinor).toBe(50000n);
  });

  it("computes the R-multiple for manual results too", () => {
    const outcome = calc({ manualNetPnlMinor: 25000n, plannedRiskMinor: 10000n });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.rMultiple).toBe("2.5000");
  });

  it("skips the R-multiple when planned risk is missing or zero", () => {
    const noRisk = calc({ exitPrice: "1.1100" });
    expect(noRisk.ok && noRisk.result.rMultiple).toBeNull();
    const zeroRisk = calc({ exitPrice: "1.1100", plannedRiskMinor: 0n });
    expect(zeroRisk.ok && zeroRisk.result.rMultiple).toBeNull();
  });
});

describe("lifecycle transitions", () => {
  it("allows OPEN→CLOSED, OPEN→CANCELLED, CLOSED→OPEN (correction), CANCELLED→OPEN", () => {
    expect(canTransition("OPEN", "CLOSED")).toBe(true);
    expect(canTransition("OPEN", "CANCELLED")).toBe(true);
    expect(canTransition("CLOSED", "OPEN")).toBe(true);
    expect(canTransition("CANCELLED", "OPEN")).toBe(true);
    expect(canTransition("CLOSED", "CANCELLED")).toBe(false);
    expect(canTransition("CANCELLED", "CLOSED")).toBe(false);
  });

  it("validates closed-trade consistency", () => {
    const open = new Date("2026-01-10T09:00:00Z");
    expect(validateCloseConsistency({ status: "OPEN", openAt: open, exitPrice: "1.1" }).ok).toBe(true); // exit alone ≠ closed
    expect(validateCloseConsistency({ status: "CLOSED", openAt: open }).ok).toBe(false); // no closeAt
    expect(validateCloseConsistency({ status: "CLOSED", openAt: open, closeAt: open, exitPrice: "1.1" }).ok).toBe(true);
    expect(validateCloseConsistency({ status: "CLOSED", openAt: open, closeAt: new Date("2026-01-09T00:00:00Z"), exitPrice: "1.1" }).ok).toBe(false);
    expect(
      validateCloseConsistency({ status: "CLOSED", openAt: open, closeAt: open, manualNetPnlMinor: 100n }).ok,
    ).toBe(true);
    expect(validateCloseConsistency({ status: "CANCELLED", openAt: open }).ok).toBe(true);
  });
});
