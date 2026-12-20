import { z } from "zod";
import { priceSchema, roundTo } from "@/modules/tools/position-size";

/**
 * Pivot point calculator. Classic floor-trader pivots from prior period
 * high/low/close (user-supplied). No market data is fetched.
 */
export const pivotPointInputSchema = z
  .object({
    high: priceSchema,
    low: priceSchema,
    close: priceSchema,
  })
  .superRefine((value, ctx) => {
    if (value.high < value.low) {
      ctx.addIssue({ code: "custom", path: ["high"], message: "High must be greater than or equal to low." });
    }
    if (value.close > value.high || value.close < value.low) {
      ctx.addIssue({ code: "custom", path: ["close"], message: "Close must fall between low and high (inclusive)." });
    }
  });

export type PivotPointInput = z.infer<typeof pivotPointInputSchema>;

export interface PivotPointResult {
  pivot: number;
  r1: number;
  r2: number;
  r3: number;
  s1: number;
  s2: number;
  s3: number;
  range: number;
  assumptions: string[];
}

export type PivotPointOutcome = { ok: true; result: PivotPointResult } | { ok: false; error: string };

export function calculatePivotPoints(input: PivotPointInput): PivotPointOutcome {
  const parsed = pivotPointInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { high, low, close } = parsed.data;
  const pivot = (high + low + close) / 3;
  const range = high - low;
  const r1 = 2 * pivot - low;
  const s1 = 2 * pivot - high;
  const r2 = pivot + range;
  const s2 = pivot - range;
  const r3 = high + 2 * (pivot - low);
  const s3 = low - 2 * (high - pivot);
  return {
    ok: true,
    result: {
      pivot: roundTo(pivot, 8),
      r1: roundTo(r1, 8),
      r2: roundTo(r2, 8),
      r3: roundTo(r3, 8),
      s1: roundTo(s1, 8),
      s2: roundTo(s2, 8),
      s3: roundTo(s3, 8),
      range: roundTo(range, 8),
      assumptions: [
        "Classic floor-trader pivot formula using the prior period high, low, and close you supplied.",
        "P = (H + L + C) / 3; R1 = 2P − L; S1 = 2P − H; R2 = P + (H − L); S2 = P − (H − L); R3 = H + 2(P − L); S3 = L − 2(H − P).",
        "Pivot levels are reference levels only. They do not predict price or guarantee reactions.",
      ],
    },
  };
}
