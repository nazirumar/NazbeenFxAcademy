import { z } from "zod";
import { roundTo } from "@/modules/tools/position-size";

/**
 * Gain/loss percentage calculator. Pure math on user-supplied numbers.
 * No prices are fetched and no performance is implied.
 */
export const gainLossInputSchema = z
  .object({
    startingValue: z.coerce.number().positive().max(1_000_000_000_000),
    endingValue: z.coerce.number().min(0).max(1_000_000_000_000),
  })
  .superRefine((value, ctx) => {
    if (value.startingValue === 0) {
      ctx.addIssue({ code: "custom", path: ["startingValue"], message: "Starting value must be greater than zero." });
    }
  });

export type GainLossInput = z.infer<typeof gainLossInputSchema>;

export interface GainLossResult {
  startingValue: number;
  endingValue: number;
  difference: number;
  percentChange: number;
  outcome: "GAIN" | "LOSS" | "BREAKEVEN";
  assumptions: string[];
}

export type GainLossOutcome = { ok: true; result: GainLossResult } | { ok: false; error: string };

export function calculateGainLoss(input: GainLossInput): GainLossOutcome {
  const parsed = gainLossInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { startingValue, endingValue } = parsed.data;
  const difference = endingValue - startingValue;
  const percentChange = (difference / startingValue) * 100;
  const outcome = difference > 0 ? "GAIN" : difference < 0 ? "LOSS" : "BREAKEVEN";
  return {
    ok: true,
    result: {
      startingValue: roundTo(startingValue, 8),
      endingValue: roundTo(endingValue, 8),
      difference: roundTo(difference, 8),
      percentChange: roundTo(percentChange, 6),
      outcome,
      assumptions: [
        "Formula: ((ending value − starting value) / starting value) × 100.",
        "This is arithmetic percentage change on values you entered. It is not investment advice or a performance claim.",
        "Fees, funding, slippage, taxes, and compounding effects are not included unless you include them in the values.",
      ],
    },
  };
}
