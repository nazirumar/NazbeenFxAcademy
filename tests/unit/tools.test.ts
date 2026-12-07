import { describe, expect, it } from "vitest";
import {
  derivePairCurrencies,
  getInstrumentSpec,
  quoteCurrencyFromSymbol,
  resolveSpec,
  INSTRUMENT_SPECS,
} from "@/modules/tools/instruments";
import {
  calculatePositionSize,
  resolveQuoteToAccountRate,
  positionSizeInputSchema,
} from "@/modules/tools/position-size";
import { calculatePipValue } from "@/modules/tools/pip-calculator";
import { calculateRiskReward, riskRewardInputSchema } from "@/modules/tools/risk-reward";

const base = {
  symbol: "EURUSD",
  accountCurrency: "USD",
  accountBalance: 10_000,
  riskMode: "PERCENT",
  riskPercent: 1,
  tradeDirection: "BUY",
  entryPrice: 1.1,
  stopLossPrice: 1.09,
} as const;

function positionSize(overrides: Partial<Parameters<typeof calculatePositionSize>[0]> = {}) {
  return calculatePositionSize({ ...base, ...overrides } as Parameters<typeof calculatePositionSize>[0]);
}

describe("instrument specifications", () => {
  it("uses JPY pip conventions for JPY-quoted pairs", () => {
    const jpy = getInstrumentSpec("USDJPY");
    expect(jpy?.pipSize).toBe(0.01);
    expect(jpy?.category).toBe("JPY_QUOTE");
    const eur = getInstrumentSpec("EURUSD");
    expect(eur?.pipSize).toBe(0.0001);
    expect(eur?.contractSize).toBe(100_000);
  });

  it("configures gold with metal conventions, not FX conventions", () => {
    const gold = getInstrumentSpec("XAUUSD");
    expect(gold?.contractSize).toBe(100);
    expect(gold?.pipSize).toBe(0.1);
    expect(gold?.tickSize).toBe(0.01);
  });

  it("resolves overrides over registry values and requires both specs for CUSTOM", () => {
    const overridden = resolveSpec({ symbol: "EURUSD", contractSize: 10_000, pipSize: 0.0002 });
    expect(overridden.ok && overridden.spec.contractSize).toBe(10_000);
    expect(overridden.ok && overridden.spec.pipSize).toBe(0.0002);
    const custom = resolveSpec({ symbol: "CUSTOM" });
    expect(custom.ok).toBe(false);
    const customFull = resolveSpec({ symbol: "CUSTOM", contractSize: 500, pipSize: 0.5 });
    expect(customFull.ok).toBe(true);
  });

  it("rejects unknown symbols with a clear error", () => {
    const outcome = resolveSpec({ symbol: "DOGEUSD" });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.error).toContain("Unknown instrument");
  });

  it("accepts an unlisted pair when the user supplies its specification", () => {
    const outcome = resolveSpec({ symbol: "EURTRY", contractSize: 100_000, pipSize: 0.0001 });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.spec.baseCurrency).toBe("EUR");
    expect(outcome.spec.quoteCurrency).toBe("TRY");
    expect(outcome.spec.note).toContain("supplied by you");
  });

  it("derives pair currencies and quote codes for unlisted six-letter pairs", () => {
    expect(derivePairCurrencies("eurtrY")).toEqual({ base: "EUR", quote: "TRY" });
    expect(derivePairCurrencies("CUSTOM")).toBeNull();
    expect(quoteCurrencyFromSymbol("EURTRY")).toBe("TRY");
    expect(quoteCurrencyFromSymbol("USDJPY")).toBe("JPY");
  });
});

describe("position size engine", () => {
  it("sizes a EURUSD BUY with a USD account (1% risk, 100-pip stop)", () => {
    const outcome = positionSize({});
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    // Risk 100 USD; pip value per lot = 100000 × 0.0001 = 10 USD; stop = 100 pips.
    // lots = 100 / (100 × 10) = 0.1
    expect(outcome.result.riskAmount).toBe(100);
    expect(outcome.result.stopDistancePips).toBe(100);
    expect(outcome.result.pipValuePerLotAccount).toBe(10);
    expect(outcome.result.lots).toBe(0.1);
    expect(outcome.result.estimatedLossAtStop).toBe(100);
    expect(outcome.result.riskPercentOfBalance).toBe(1);
  });

  it("rounds DOWN so realized risk never exceeds the budget", () => {
    // Risk 100 USD, stop 97 pips → 100/(97×10)=0.1031 → 0.10 lots (not 0.11).
    const outcome = positionSize({ stopLossPrice: 1.0903 });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.lots).toBe(0.1);
    expect(outcome.result.estimatedLossAtStop).toBeLessThanOrEqual(100);
  });

  it("converts quote currency into an NGN account with the user's rate", () => {
    const outcome = positionSize({
      accountCurrency: "NGN",
      accountBalance: 10_000_000,
      riskPercent: 2,
      conversionRates: { USD: 1500 },
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    // Risk 200,000 NGN; pip value per lot = 10 USD × 1500 = 15,000 NGN; stop 100 pips.
    expect(outcome.result.pipValuePerLotAccount).toBe(15_000);
    expect(outcome.result.lots).toBe(0.13); // 200000/(100×15000)=0.1333 → 0.13
    expect(outcome.result.usedConversionRate).toBe(1500);
  });

  it("rejects a missing conversion rate for an NGN account", () => {
    const outcome = positionSize({ accountCurrency: "NGN" });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toContain("USD→NGN conversion rate is required");
  });

  it("requires a JPY→USD rate when the account is USD (never invents rates)", () => {
    const outcome = positionSize({ symbol: "USDJPY", entryPrice: 150, stopLossPrice: 149.5 });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toContain("JPY→USD");
  });

  it("handles a JPY pair with supplied conversion (FIXED risk)", () => {
    const outcome = positionSize({
      symbol: "USDJPY",
      entryPrice: 150,
      stopLossPrice: 149.5,
      riskMode: "FIXED",
      riskAmount: 50,
      accountBalance: 5_000,
      conversionRates: { JPY: 1 / 150 },
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    // Pip value = 1000 JPY × (1/150) USD ≈ 6.67 USD; stop 50 pips → 50/(50×6.67)=0.15 lots.
    expect(outcome.result.lots).toBe(0.15);
  });

  it("rejects SELL stops on the wrong side and equal levels", () => {
    const sellWrong = positionSize({ tradeDirection: "SELL", entryPrice: 1.1, stopLossPrice: 1.09 });
    expect(sellWrong.ok).toBe(false);
    if (!sellWrong.ok) expect(sellWrong.error).toContain("must be above");
    const equal = positionSize({ entryPrice: 1.1, stopLossPrice: 1.1 });
    expect(equal.ok).toBe(false);
    if (!equal.ok) expect(equal.error).toContain("cannot equal");
  });

  it("sizes an unlisted pair when the contract specification is supplied", () => {
    const outcome = positionSize({
      symbol: "EURTRY",
      entryPrice: 40,
      stopLossPrice: 39.9,
      contractSize: 100_000,
      pipSize: 0.01,
      conversionRates: { TRY: 0.03 },
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    // Pip value = 1000 TRY × 0.03 = 30 USD; stop 10 pips → 100/(10×30)=0.33 lots.
    expect(outcome.result.pipValuePerLotAccount).toBe(30);
    expect(outcome.result.lots).toBe(0.33);
    expect(outcome.result.usedConversionRate).toBe(0.03);
  });

  it("accepts any three-letter account currency, not a fixed list", () => {
    const kwd = positionSizeInputSchema.safeParse({ ...base, accountCurrency: "KWD" });
    expect(kwd.success).toBe(true);
    if (kwd.success) expect(kwd.data.accountCurrency).toBe("KWD");
    const spaced = positionSizeInputSchema.safeParse({ ...base, accountCurrency: " eur " });
    expect(spaced.success).toBe(true);
    if (spaced.success) expect(spaced.data.accountCurrency).toBe("EUR");
    expect(positionSizeInputSchema.safeParse({ ...base, accountCurrency: "US" }).success).toBe(false);
  });

  it("rejects invalid balances and risk values via validation", () => {
    const schema = positionSizeInputSchema;
    expect(schema.safeParse({ ...base, accountBalance: 0 }).success).toBe(false);
    expect(schema.safeParse({ ...base, riskPercent: 0 }).success).toBe(false);
    expect(schema.safeParse({ ...base, entryPrice: -1 }).success).toBe(false);
    const fixedNoAmount = schema.safeParse({ ...base, riskMode: "FIXED" });
    expect(fixedNoAmount.success).toBe(false);
  });

  it("honors a configurable contract size (mini-lot style)", () => {
    const outcome = positionSize({ contractSize: 10_000, riskAmount: 100, riskMode: "FIXED" });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    // Pip value = 10000 × 0.0001 = 1 USD; lots = 100/(100×1) = 1.
    expect(outcome.result.pipValuePerLotAccount).toBe(1);
    expect(outcome.result.lots).toBe(1);
    expect(outcome.result.units).toBe(10_000);
  });

  it("reports a minimum-size violation when the budget is too small", () => {
    // 1 USD budget / (100 pips × 10 USD pip value) = 0.001 lots → floor 0.00.
    const tiny = positionSize({ riskAmount: 1, riskMode: "FIXED", riskPercent: undefined });
    expect(tiny.ok).toBe(false);
    if (!tiny.ok) expect(tiny.error).toContain("too small");
  });
});

describe("pip calculator", () => {
  const pipBase = {
    symbol: "EURUSD",
    accountCurrency: "USD",
    lots: 1,
    tradeDirection: "BUY",
    entryPrice: 1.1,
  } as const;

  it("values a standard FX pair (10 USD per pip per lot)", () => {
    const outcome = calculatePipValue({ ...pipBase } as Parameters<typeof calculatePipValue>[0]);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.pipValuePerStandardLotAccount).toBe(10);
    expect(outcome.result.ticksPerPip).toBe(10);
    expect(outcome.result.units).toBe(100_000);
  });

  it("scales with lot size and computes P/L with exit price (BUY)", () => {
    const outcome = calculatePipValue({
      ...pipBase,
      lots: 0.5,
      exitPrice: 1.105,
    } as Parameters<typeof calculatePipValue>[0]);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.pipValueForLots).toBe(5);
    expect(outcome.result.pipDistance).toBe(50);
    expect(outcome.result.estimatedProfitLoss).toBe(250);
  });

  it("negates P/L for a losing SELL", () => {
    const outcome = calculatePipValue({
      ...pipBase,
      lots: 1,
      tradeDirection: "SELL",
      exitPrice: 1.105,
    } as Parameters<typeof calculatePipValue>[0]);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.estimatedProfitLoss).toBe(-500);
  });

  it("values a JPY pair with conversion (1000 JPY → USD)", () => {
    const outcome = calculatePipValue({
      symbol: "USDJPY",
      accountCurrency: "USD",
      lots: 1,
      tradeDirection: "BUY",
      entryPrice: 150,
      conversionRates: { JPY: 1 / 150 },
    } as Parameters<typeof calculatePipValue>[0]);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.pipValuePerStandardLotQuote).toBe(1000);
    expect(outcome.result.pipValuePerStandardLotAccount).toBeCloseTo(6.67, 1);
  });

  it("values gold with configured metal specs (not FX specs)", () => {
    const outcome = calculatePipValue({
      ...pipBase,
      symbol: "XAUUSD",
      entryPrice: 2400,
    } as Parameters<typeof calculatePipValue>[0]);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    // Pip value = 100 oz × 0.1 = 10 USD per lot (account USD = quote).
    expect(outcome.result.pipValuePerStandardLotAccount).toBe(10);
    expect(outcome.result.ticksPerPip).toBe(10);
  });

  it("accepts a pip-value override and reports it", () => {
    const outcome = calculatePipValue({
      ...pipBase,
      accountCurrency: "NGN",
      pipValueOverride: 15_000,
    } as Parameters<typeof calculatePipValue>[0]);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.pipValuePerStandardLotAccount).toBe(15_000);
    expect(outcome.result.usedPipValueOverride).toBe(true);
  });

  it("rejects unsupported instruments and missing conversion", () => {
    const unknown = calculatePipValue({ ...pipBase, symbol: "SPX500" } as Parameters<typeof calculatePipValue>[0]);
    expect(unknown.ok).toBe(false);
    const noRate = calculatePipValue({
      ...pipBase,
      accountCurrency: "NGN",
    } as Parameters<typeof calculatePipValue>[0]);
    expect(noRate.ok).toBe(false);
    if (!noRate.ok) expect(noRate.error).toContain("USD→NGN");
  });
});

describe("risk/reward engine", () => {
  const rrBase = {
    symbol: "EURUSD",
    accountCurrency: "USD",
    accountBalance: 10_000,
    tradeDirection: "BUY",
    entryPrice: 1.1,
    stopLossPrice: 1.09,
    takeProfitPrice: 1.12,
    lots: 1,
  } as const;

  it("computes a 1:2 BUY with pip-based money outcomes", () => {
    const outcome = calculateRiskReward({ ...rrBase } as Parameters<typeof calculateRiskReward>[0]);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.riskRewardRatio).toBe(2);
    expect(outcome.result.breakEvenWinRatePercent).toBeCloseTo(33.3, 1);
    expect(outcome.result.estimatedPotentialLoss).toBe(1000);
    expect(outcome.result.estimatedPotentialProfit).toBe(2000);
    expect(outcome.result.riskPercentOfBalance).toBe(10);
  });

  it("computes a SELL 1:3 with direction-aware distances", () => {
    const outcome = calculateRiskReward({
      ...rrBase,
      tradeDirection: "SELL",
      entryPrice: 1.1,
      stopLossPrice: 1.11,
      takeProfitPrice: 1.07,
    } as Parameters<typeof calculateRiskReward>[0]);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.riskPips).toBe(100);
    expect(outcome.result.rewardPips).toBe(300);
    expect(outcome.result.riskRewardRatio).toBe(3);
    expect(outcome.result.breakEvenWinRatePercent).toBe(25);
  });

  it("solves lot size from a risk amount (rounded down)", () => {
    const outcome = calculateRiskReward({
      ...rrBase,
      lots: undefined,
      riskAmount: 100,
    } as unknown as Parameters<typeof calculateRiskReward>[0]);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    // 100/(100×10) = 0.1 lots; realized loss at stop = 100.
    expect(outcome.result.lots).toBe(0.1);
    expect(outcome.result.estimatedPotentialLoss).toBe(100);
    expect(outcome.result.estimatedPotentialProfit).toBe(200);
  });

  it("rejects wrong-side stops/targets and zero distances", () => {
    const schema = riskRewardInputSchema;
    expect(
      schema.safeParse({ ...rrBase, stopLossPrice: 1.11 }).success,
    ).toBe(false);
    expect(
      schema.safeParse({ ...rrBase, takeProfitPrice: 1.09 }).success,
    ).toBe(false);
    const engine = calculateRiskReward({
      ...rrBase,
      stopLossPrice: 1.1,
    } as Parameters<typeof calculateRiskReward>[0]);
    expect(engine.ok).toBe(false);
    if (!engine.ok) expect(engine.error).toContain("positive");
  });

  it("requires lots or riskAmount and never both missing", () => {
    const schema = riskRewardInputSchema;
    expect(schema.safeParse({ ...rrBase, lots: undefined }).success).toBe(false);
  });

  it("does not guarantee profitability — the label travels with the result", () => {
    const outcome = calculateRiskReward({ ...rrBase } as Parameters<typeof calculateRiskReward>[0]);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const joined = outcome.result.assumptions.join(" ");
    expect(joined).toContain("does not guarantee profitability");
    expect(joined).toContain("BEFORE trading costs");
  });
});

describe("conversion helper", () => {
  it("returns null rate when quote equals account currency", () => {
    const spec = getInstrumentSpec("EURUSD")!;
    const same = resolveQuoteToAccountRate(spec, "USD", undefined);
    expect(same.ok && same.rate).toBe(null);
  });

  it("rejects zero, negative or missing rates", () => {
    const spec = getInstrumentSpec("EURUSD")!;
    expect(resolveQuoteToAccountRate(spec, "NGN", undefined).ok).toBe(false);
    expect(resolveQuoteToAccountRate(spec, "NGN", { USD: 0 }).ok).toBe(false);
    expect(resolveQuoteToAccountRate(spec, "NGN", { USD: -5 }).ok).toBe(false);
    const good = resolveQuoteToAccountRate(spec, "NGN", { USD: 1500 });
    expect(good.ok && good.rate).toBe(1500);
  });

  it("keeps the registry honest — every spec carries an assumption note", () => {
    for (const spec of INSTRUMENT_SPECS) {
      expect(spec.note.toLowerCase()).toContain("reference convention");
    }
  });
});
