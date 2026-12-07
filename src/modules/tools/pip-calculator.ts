import { z } from "zod";
import { currencyCodeSchema } from "@/config/currencies";
import { resolveSpec } from "@/modules/tools/instruments";
import {
  resolveQuoteToAccountRate,
  priceSchema,
  lotsSchema,
  roundTo,
} from "@/modules/tools/position-size";

/**
 * Pip & lot engine. Distinguishes pip, point and tick; never assumes a
 * 100,000-unit contract or a universal pip size; conversion rates are always
 * user-supplied. All outputs are estimates.
 */

export const pipCalculatorInputSchema = z
  .object({
    symbol: z.string().trim().min(3).max(16),
    accountCurrency: currencyCodeSchema,
    lots: lotsSchema,
    tradeDirection: z.enum(["BUY", "SELL"]),
    entryPrice: priceSchema,
    exitPrice: priceSchema.optional(),
    contractSize: z.coerce.number().positive().max(100_000_000).optional(),
    pipSize: z.coerce.number().positive().max(10).optional(),
    tickSize: z.coerce.number().positive().max(10).optional(),
    /** Optional pip-value override (per standard lot, in ACCOUNT currency). */
    pipValueOverride: z.coerce.number().positive().max(1_000_000).optional(),
    conversionRates: z
      .record(z.string().length(3), z.coerce.number().positive().max(10_000))
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.exitPrice !== undefined && value.entryPrice === value.exitPrice) {
      ctx.addIssue({ code: "custom", path: ["exitPrice"], message: "Exit price cannot equal the entry price." });
    }
  });

export type PipCalculatorInput = z.infer<typeof pipCalculatorInputSchema>;

export interface PipCalculatorResult {
  symbol: string;
  category: string;
  pipSize: number;
  tickSize: number;
  /** Ticks per pip (e.g. EURUSD: 0.0001/0.00001 = 10). */
  ticksPerPip: number;
  contractSize: number;
  lots: number;
  units: number;
  pipValuePerStandardLotAccount: number;
  pipValuePerStandardLotQuote: number;
  pipValueForLots: number;
  exitPrice: number | null;
  pipDistance: number | null;
  estimatedProfitLoss: number | null;
  usedConversionRate: number | null;
  usedPipValueOverride: boolean;
  assumptions: string[];
}

export type PipCalculatorOutcome =
  | { ok: true; result: PipCalculatorResult }
  | { ok: false; error: string };

export function calculatePipValue(input: PipCalculatorInput): PipCalculatorOutcome {
  const spec = resolveSpec({
    symbol: input.symbol,
    contractSize: input.contractSize,
    pipSize: input.pipSize,
    tickSize: input.tickSize,
  });
  if (!spec.ok) return { ok: false, error: spec.error };

  let pipValuePerStandardLotAccount: number;
  const pipValuePerStandardLotQuote = spec.spec.contractSize * spec.spec.pipSize;
  let usedRate: number | null = null;

  if (input.pipValueOverride !== undefined) {
    // Broker-supplied pip value wins — brokers may quote pip values directly.
    pipValuePerStandardLotAccount = input.pipValueOverride;
    usedRate = null;
  } else {
    const rateCheck = resolveQuoteToAccountRate(spec.spec, input.accountCurrency, input.conversionRates);
    if (!rateCheck.ok) return { ok: false, error: rateCheck.error };
    usedRate = rateCheck.rate;
    pipValuePerStandardLotAccount = pipValuePerStandardLotQuote * (rateCheck.rate ?? 1);
  }

  const pipDistance = input.exitPrice !== undefined ? Math.abs(input.exitPrice - input.entryPrice) / spec.spec.pipSize : null;
  const pipValueForLots = pipValuePerStandardLotAccount * input.lots;
  // Signed P&L: BUY profits when exit > entry; SELL profits when exit < entry.
  const estimatedProfitLoss =
    input.exitPrice !== undefined
      ? ((input.exitPrice - input.entryPrice) / spec.spec.pipSize) *
        pipValueForLots *
        (input.tradeDirection === "BUY" ? 1 : -1)
      : null;

  const assumptions: string[] = [
    spec.spec.note,
    "Pip, point and tick are distinct: the pip is the reference movement (this instrument: " +
      `${spec.spec.pipSize}), a point is the smallest quoted decimal (tick size: ${spec.spec.tickSize}), ` +
      "and a tick is the smallest tradable increment.",
    "Estimate only — realized P&L differs by spread, commission, slippage, swaps and broker rounding.",
  ];
  if (input.pipValueOverride !== undefined) {
    assumptions.push("Using your pip-value override as the per-standard-lot pip value in the account currency.");
  } else if (usedRate !== null) {
    assumptions.push(
      `Quote-to-account conversion uses the rate you supplied (1 ${spec.spec.quoteCurrency} = ${usedRate} ${input.accountCurrency}).`,
    );
  }

  return {
    ok: true,
    result: {
      symbol: spec.spec.symbol,
      category: spec.spec.category,
      pipSize: spec.spec.pipSize,
      tickSize: spec.spec.tickSize,
      ticksPerPip: roundTo(spec.spec.pipSize / spec.spec.tickSize, 2),
      contractSize: spec.spec.contractSize,
      lots: input.lots,
      units: Math.round(input.lots * spec.spec.contractSize),
      pipValuePerStandardLotAccount: roundTo(pipValuePerStandardLotAccount, 2),
      pipValuePerStandardLotQuote: roundTo(pipValuePerStandardLotQuote, 2),
      pipValueForLots: roundTo(pipValueForLots, 2),
      exitPrice: input.exitPrice ?? null,
      pipDistance: pipDistance !== null ? roundTo(pipDistance, 1) : null,
      estimatedProfitLoss: estimatedProfitLoss !== null ? roundTo(estimatedProfitLoss, 2) : null,
      usedConversionRate: usedRate,
      usedPipValueOverride: input.pipValueOverride !== undefined,
      assumptions,
    },
  };
}
