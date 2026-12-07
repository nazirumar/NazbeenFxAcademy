import { z } from "zod";
import { currencyCodeSchema } from "@/config/currencies";
import { resolveSpec } from "@/modules/tools/instruments";
import {
  resolveQuoteToAccountRate,
  priceSchema,
  lotsSchema,
  accountBalanceSchema,
  riskAmountSchema,
  roundTo,
} from "@/modules/tools/position-size";

/**
 * Risk/reward engine. BUY: risk = entry − stop, reward = target − entry.
 * SELL: risk = stop − entry, reward = entry − target. Distances must be
 * positive and direction-consistent. Break-even win rate is a MATHEMATICAL
 * estimate before costs — a good ratio does not guarantee profitability.
 */

export const riskRewardInputSchema = z
  .object({
    symbol: z.string().trim().min(3).max(16),
    accountCurrency: currencyCodeSchema,
    accountBalance: accountBalanceSchema,
    tradeDirection: z.enum(["BUY", "SELL"]),
    entryPrice: priceSchema,
    stopLossPrice: priceSchema,
    takeProfitPrice: priceSchema,
    lots: lotsSchema.optional(),
    /** Alternative to lots: solve the size from this budget. */
    riskAmount: riskAmountSchema.optional(),
    contractSize: z.coerce.number().positive().max(100_000_000).optional(),
    pipSize: z.coerce.number().positive().max(10).optional(),
    tickSize: z.coerce.number().positive().max(10).optional(),
    pipValueOverride: z.coerce.number().positive().max(1_000_000).optional(),
    conversionRates: z
      .record(z.string().length(3), z.coerce.number().positive().max(10_000))
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.lots === undefined && value.riskAmount === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["lots"],
        message: "Provide a lot size or a risk amount — the other is calculated.",
      });
    }
    if (value.entryPrice === value.stopLossPrice) {
      ctx.addIssue({ code: "custom", path: ["stopLossPrice"], message: "Stop-loss cannot equal the entry price." });
    }
    if (value.entryPrice === value.takeProfitPrice) {
      ctx.addIssue({ code: "custom", path: ["takeProfitPrice"], message: "Take-profit cannot equal the entry price." });
    }
    if (value.tradeDirection === "BUY") {
      if (value.stopLossPrice >= value.entryPrice) {
        ctx.addIssue({
          code: "custom",
          path: ["stopLossPrice"],
          message: "For a BUY, the stop-loss must be below the entry price.",
        });
      }
      if (value.takeProfitPrice <= value.entryPrice) {
        ctx.addIssue({
          code: "custom",
          path: ["takeProfitPrice"],
          message: "For a BUY, the take-profit must be above the entry price.",
        });
      }
    } else {
      if (value.stopLossPrice <= value.entryPrice) {
        ctx.addIssue({
          code: "custom",
          path: ["stopLossPrice"],
          message: "For a SELL, the stop-loss must be above the entry price.",
        });
      }
      if (value.takeProfitPrice >= value.entryPrice) {
        ctx.addIssue({
          code: "custom",
          path: ["takeProfitPrice"],
          message: "For a SELL, the take-profit must be below the entry price.",
        });
      }
    }
  });

export type RiskRewardInput = z.infer<typeof riskRewardInputSchema>;

export interface RiskRewardResult {
  symbol: string;
  tradeDirection: "BUY" | "SELL";
  riskDistancePrice: number;
  rewardDistancePrice: number;
  riskPips: number;
  rewardPips: number;
  riskRewardRatio: number;
  breakEvenWinRatePercent: number;
  riskAmount: number;
  estimatedPotentialProfit: number;
  estimatedPotentialLoss: number;
  riskPercentOfBalance: number;
  rewardPercentOfBalance: number;
  lots: number | null;
  pipValuePerLotAccount: number | null;
  usedConversionRate: number | null;
  assumptions: string[];
}

export type RiskRewardOutcome =
  | { ok: true; result: RiskRewardResult }
  | { ok: false; error: string };

export function calculateRiskReward(input: RiskRewardInput): RiskRewardOutcome {
  const spec = resolveSpec({
    symbol: input.symbol,
    contractSize: input.contractSize,
    pipSize: input.pipSize,
    tickSize: input.tickSize,
  });
  if (!spec.ok) return { ok: false, error: spec.error };

  const riskDistancePrice =
    input.tradeDirection === "BUY" ? input.entryPrice - input.stopLossPrice : input.stopLossPrice - input.entryPrice;
  const rewardDistancePrice =
    input.tradeDirection === "BUY" ? input.takeProfitPrice - input.entryPrice : input.entryPrice - input.takeProfitPrice;

  if (riskDistancePrice <= 0) return { ok: false, error: "Risk distance must be positive — check the stop-loss side." };
  if (rewardDistancePrice <= 0) return { ok: false, error: "Reward distance must be positive — check the take-profit side." };

  const riskPips = riskDistancePrice / spec.spec.pipSize;
  const rewardPips = rewardDistancePrice / spec.spec.pipSize;
  const riskRewardRatio = rewardDistancePrice / riskDistancePrice;

  let pipValuePerLotAccount: number | null = null;
  let usedRate: number | null = null;
  if (input.lots !== undefined || input.riskAmount !== undefined) {
    if (input.pipValueOverride !== undefined) {
      pipValuePerLotAccount = input.pipValueOverride;
    } else {
      const rateCheck = resolveQuoteToAccountRate(spec.spec, input.accountCurrency, input.conversionRates);
      if (!rateCheck.ok) return { ok: false, error: rateCheck.error };
      usedRate = rateCheck.rate;
      pipValuePerLotAccount = spec.spec.contractSize * spec.spec.pipSize * (rateCheck.rate ?? 1);
    }
  }

  // Solve either direction: given lots → risk amount; given risk amount → lots.
  let lots: number | null = null;
  let riskAmount: number;
  if (input.lots !== undefined && pipValuePerLotAccount !== null) {
    lots = input.lots;
    riskAmount = riskPips * pipValuePerLotAccount * lots;
  } else if (input.riskAmount !== undefined && pipValuePerLotAccount !== null) {
    riskAmount = input.riskAmount;
    const exactLots = riskAmount / (riskPips * pipValuePerLotAccount);
    lots = Math.floor(exactLots * 100 + 1e-9) / 100;
    if (lots <= 0) {
      return {
        ok: false,
        error:
          "The risk amount is too small for this stop distance — even 0.01 lots would exceed the budget. Increase the risk amount or tighten the stop.",
      };
    }
    riskAmount = lots * riskPips * pipValuePerLotAccount;
  } else {
    // Ratio-only mode (no lot size, no risk amount): percentages still work.
    riskAmount = 0;
  }

  const estimatedPotentialLoss = lots !== null && pipValuePerLotAccount !== null ? riskAmount : 0;
  const estimatedPotentialProfit =
    lots !== null && pipValuePerLotAccount !== null ? rewardPips * pipValuePerLotAccount * lots : 0;

  const assumptions: string[] = [
    spec.spec.note,
    "Break-even win rate is a mathematical estimate BEFORE trading costs (spreads, commissions, slippage, swaps). A favourable risk/reward ratio does not guarantee profitability.",
    "Estimate only — realized results differ by execution quality and broker specifications.",
  ];
  if (usedRate !== null) {
    assumptions.push(
      `Quote-to-account conversion uses the rate you supplied (1 ${spec.spec.quoteCurrency} = ${usedRate} ${input.accountCurrency}).`,
    );
  }
  if (input.riskAmount !== undefined && lots !== null) {
    assumptions.push(`Lot size solved from the risk amount and rounded down to 0.01 lots (used: ${lots} lots).`);
  }

  return {
    ok: true,
    result: {
      symbol: spec.spec.symbol,
      tradeDirection: input.tradeDirection,
      riskDistancePrice: roundTo(riskDistancePrice, spec.spec.displayPrecision),
      rewardDistancePrice: roundTo(rewardDistancePrice, spec.spec.displayPrecision),
      riskPips: roundTo(riskPips, 1),
      rewardPips: roundTo(rewardPips, 1),
      riskRewardRatio: roundTo(riskRewardRatio, 2),
      breakEvenWinRatePercent: roundTo((1 / (1 + riskRewardRatio)) * 100, 1),
      riskAmount: roundTo(riskAmount, 2),
      estimatedPotentialProfit: roundTo(estimatedPotentialProfit, 2),
      estimatedPotentialLoss: roundTo(estimatedPotentialLoss, 2),
      riskPercentOfBalance: roundTo((estimatedPotentialLoss / input.accountBalance) * 100, 2),
      rewardPercentOfBalance: roundTo((estimatedPotentialProfit / input.accountBalance) * 100, 2),
      lots,
      pipValuePerLotAccount: pipValuePerLotAccount !== null ? roundTo(pipValuePerLotAccount, 2) : null,
      usedConversionRate: usedRate,
      assumptions,
    },
  };
}
