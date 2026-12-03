import { z } from "zod";
import { resolveSpec, type ConversionRates, type InstrumentSpec } from "@/modules/tools/instruments";

/**
 * Position sizing engine. Risk budget and stop distance are converted into a
 * position size using the monetary value of one pip in the ACCOUNT currency.
 * Conversion rates are always user-supplied — the tool never invents rates.
 * All outputs are estimates (spread, commission, slippage, swaps excluded).
 */

export const priceSchema = z.coerce.number().positive().max(10_000_000);
export const lotsSchema = z.coerce.number().positive().max(10_000);
export const accountBalanceSchema = z.coerce.number().positive().max(100_000_000_000);
export const riskPercentSchema = z.coerce.number().positive().max(100);
export const riskAmountSchema = z.coerce.number().positive().max(100_000_000_000);

export const ACCOUNT_CURRENCY_VALUES = ["USD", "NGN", "EUR", "GBP", "JPY", "CAD", "AUD", "CHF", "ZAR", "KES", "GHS"] as const;
export type AccountCurrency = (typeof ACCOUNT_CURRENCY_VALUES)[number];

export const positionSizeInputSchema = z
  .object({
    symbol: z.string().trim().min(3).max(16),
    accountCurrency: z.enum(ACCOUNT_CURRENCY_VALUES),
    /** The balance the risk percentage applies to (also shown for FIXED mode). */
    accountBalance: accountBalanceSchema,
    riskMode: z.enum(["PERCENT", "FIXED"]),
    riskPercent: riskPercentSchema.optional(),
    riskAmount: riskAmountSchema.optional(),
    tradeDirection: z.enum(["BUY", "SELL"]),
    entryPrice: priceSchema,
    stopLossPrice: priceSchema,
    contractSize: z.coerce.number().positive().max(100_000_000).optional(),
    pipSize: z.coerce.number().positive().max(10).optional(),
    tickSize: z.coerce.number().positive().max(10).optional(),
    /** quote→account currency conversion rates, supplied by the user. */
    conversionRates: z
      .record(z.string().length(3), z.coerce.number().positive().max(10_000))
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.riskMode === "PERCENT" && (value.riskPercent === undefined || value.riskPercent <= 0)) {
      ctx.addIssue({ code: "custom", path: ["riskPercent"], message: "A positive risk percentage is required." });
    }
    if (value.riskMode === "FIXED" && (value.riskAmount === undefined || value.riskAmount <= 0)) {
      ctx.addIssue({ code: "custom", path: ["riskAmount"], message: "A positive fixed risk amount is required." });
    }
    if (value.entryPrice === value.stopLossPrice) {
      ctx.addIssue({ code: "custom", path: ["stopLossPrice"], message: "Stop-loss cannot equal the entry price." });
    }
    if (value.tradeDirection === "BUY" && value.stopLossPrice >= value.entryPrice) {
      ctx.addIssue({
        code: "custom",
        path: ["stopLossPrice"],
        message: "For a BUY, the stop-loss must be below the entry price.",
      });
    }
    if (value.tradeDirection === "SELL" && value.stopLossPrice <= value.entryPrice) {
      ctx.addIssue({
        code: "custom",
        path: ["stopLossPrice"],
        message: "For a SELL, the stop-loss must be above the entry price.",
      });
    }
  });

export type PositionSizeInput = z.infer<typeof positionSizeInputSchema>;

export interface PositionSizeResult {
  symbol: string;
  tradeDirection: "BUY" | "SELL";
  riskAmount: number;
  accountCurrency: string;
  stopDistancePrice: number;
  stopDistancePips: number;
  pipValuePerLotAccount: number;
  pipValuePerLotQuote: number;
  lots: number;
  units: number;
  estimatedLossAtStop: number;
  riskPercentOfBalance: number;
  usedConversionRate: number | null;
  assumptions: string[];
}

export type PositionSizeOutcome =
  | { ok: true; result: PositionSizeResult }
  | { ok: false; error: string };

export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** Requires a positive user-supplied rate when quote ≠ account currency. */
export function resolveQuoteToAccountRate(
  spec: InstrumentSpec,
  accountCurrency: string,
  rates: ConversionRates | undefined,
): { ok: true; rate: number | null } | { ok: false; error: string } {
  const quote = spec.quoteCurrency.toUpperCase();
  const account = accountCurrency.toUpperCase();
  if (quote === account) return { ok: true, rate: null };
  const rate = rates?.[quote];
  if (rate === undefined || !Number.isFinite(rate) || rate <= 0) {
    return {
      ok: false,
      error: `A ${quote}→${account} conversion rate is required to express the pip value in ${account}. Provide the current rate (1 ${quote} = ? ${account}) — the tool never invents exchange rates.`,
    };
  }
  return { ok: true, rate };
}

export function calculatePositionSize(input: PositionSizeInput): PositionSizeOutcome {
  const spec = resolveSpec({
    symbol: input.symbol,
    contractSize: input.contractSize,
    pipSize: input.pipSize,
    tickSize: input.tickSize,
  });
  if (!spec.ok) return { ok: false, error: spec.error };

  // Side-of-entry validation (defense in depth — the zod schema also checks).
  if (input.entryPrice === input.stopLossPrice) {
    return { ok: false, error: "Stop-loss cannot equal the entry price." };
  }
  if (input.tradeDirection === "BUY" && input.stopLossPrice >= input.entryPrice) {
    return { ok: false, error: "For a BUY, the stop-loss must be below the entry price." };
  }
  if (input.tradeDirection === "SELL" && input.stopLossPrice <= input.entryPrice) {
    return { ok: false, error: "For a SELL, the stop-loss must be above the entry price." };
  }

  const riskAmount =
    input.riskMode === "PERCENT" ? (input.riskPercent! / 100) * input.accountBalance : input.riskAmount!;

  const rateCheck = resolveQuoteToAccountRate(spec.spec, input.accountCurrency, input.conversionRates);
  if (!rateCheck.ok) return { ok: false, error: rateCheck.error };

  const stopDistancePrice = Math.abs(input.entryPrice - input.stopLossPrice);
  const stopDistancePips = stopDistancePrice / spec.spec.pipSize;

  // Monetary value of one pip per standard lot in the QUOTE currency.
  const pipValuePerLotQuote = spec.spec.contractSize * spec.spec.pipSize;
  const conversionRate = rateCheck.rate ?? 1;
  const pipValuePerLotAccount = pipValuePerLotQuote * conversionRate;
  if (pipValuePerLotAccount <= 0) {
    return { ok: false, error: "Pip value resolved to zero — check the instrument specification." };
  }

  // Size rounds DOWN so realized risk never exceeds the target budget. The
  // epsilon absorbs float noise (e.g. 0.1 stored as 9.99999…e-2 → floor 0.09).
  const exactLots = riskAmount / (stopDistancePips * pipValuePerLotAccount);
  const lots = Math.floor(exactLots * 100 + 1e-9) / 100;
  if (lots <= 0) {
    return {
      ok: false,
      error: `The risk budget is too small for this stop distance — even the minimum tradable size (0.01 lots) would risk more than the target. Increase the risk budget or tighten the stop.`,
    };
  }

  const estimatedLossAtStop = lots * stopDistancePips * pipValuePerLotAccount;

  const assumptions: string[] = [
    spec.spec.note,
    "Estimate only — actual loss at stop can differ because of spread, commission, slippage, swaps and broker execution.",
    input.riskMode === "PERCENT"
      ? `Risk amount derived from the balance you entered (${input.riskPercent}% of ${input.accountCurrency} ${input.accountBalance.toLocaleString("en")}).`
      : "Fixed monetary risk used directly as the loss budget.",
    "Position size rounds down to 0.01 lots so realized risk never exceeds the budget.",
  ];
  if (rateCheck.rate !== null) {
    assumptions.push(
      `Quote-to-account conversion uses the rate you supplied (1 ${spec.spec.quoteCurrency} = ${rateCheck.rate} ${input.accountCurrency}).`,
    );
  }

  return {
    ok: true,
    result: {
      symbol: spec.spec.symbol,
      tradeDirection: input.tradeDirection,
      riskAmount: roundTo(riskAmount, 2),
      accountCurrency: input.accountCurrency,
      stopDistancePrice: roundTo(stopDistancePrice, spec.spec.displayPrecision),
      stopDistancePips: roundTo(stopDistancePips, 1),
      pipValuePerLotAccount: roundTo(pipValuePerLotAccount, 2),
      pipValuePerLotQuote: roundTo(pipValuePerLotQuote, 2),
      lots: roundTo(lots, 2),
      units: Math.round(lots * spec.spec.contractSize),
      estimatedLossAtStop: roundTo(estimatedLossAtStop, 2),
      riskPercentOfBalance: roundTo((estimatedLossAtStop / input.accountBalance) * 100, 2),
      usedConversionRate: rateCheck.rate,
      assumptions,
    },
  };
}
