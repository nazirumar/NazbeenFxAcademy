import { z } from "zod";
import { roundTo } from "@/modules/tools/position-size";

/**
 * Pearson correlation calculator for two user-supplied number series.
 * No market data is fetched and no correlations are invented.
 */
function parseNumberSeries(raw: string): number[] {
  return raw
    .split(/[\s,;]+/)
    .map((v) => v.trim())
    .filter((v) => v.length > 0)
    .map((v) => Number(v));
}

const seriesSchema = z.string().trim().min(1, "Enter at least two numbers.");

export const correlationInputSchema = z
  .object({
    seriesA: seriesSchema,
    seriesB: seriesSchema,
    labelA: z.string().trim().min(1).max(40).default("Series A"),
    labelB: z.string().trim().min(1).max(40).default("Series B"),
  })
  .superRefine((value, ctx) => {
    const a = parseNumberSeries(value.seriesA);
    const b = parseNumberSeries(value.seriesB);
    if (a.length < 2) ctx.addIssue({ code: "custom", path: ["seriesA"], message: "Series A needs at least 2 numeric values." });
    if (b.length < 2) ctx.addIssue({ code: "custom", path: ["seriesB"], message: "Series B needs at least 2 numeric values." });
    if (a.some((n) => !Number.isFinite(n))) ctx.addIssue({ code: "custom", path: ["seriesA"], message: "Series A contains a non-numeric value." });
    if (b.some((n) => !Number.isFinite(n))) ctx.addIssue({ code: "custom", path: ["seriesB"], message: "Series B contains a non-numeric value." });
    if (a.length >= 2 && b.length >= 2 && a.length !== b.length) {
      ctx.addIssue({ code: "custom", path: ["seriesB"], message: `Series lengths must match (${a.length} vs ${b.length}).` });
    }
  });

export type CorrelationInput = z.input<typeof correlationInputSchema>;

export interface CorrelationResult {
  labelA: string;
  labelB: string;
  count: number;
  correlation: number;
  strength: "STRONG_NEGATIVE" | "MODERATE_NEGATIVE" | "WEAK_NEGATIVE" | "NEAR_ZERO" | "WEAK_POSITIVE" | "MODERATE_POSITIVE" | "STRONG_POSITIVE";
  summary: string;
  assumptions: string[];
}

export type CorrelationOutcome = { ok: true; result: CorrelationResult } | { ok: false; error: string };

function strengthFor(r: number): CorrelationResult["strength"] {
  const abs = Math.abs(r);
  if (abs < 0.2) return "NEAR_ZERO";
  if (abs < 0.5) return r < 0 ? "WEAK_NEGATIVE" : "WEAK_POSITIVE";
  if (abs < 0.8) return r < 0 ? "MODERATE_NEGATIVE" : "MODERATE_POSITIVE";
  return r < 0 ? "STRONG_NEGATIVE" : "STRONG_POSITIVE";
}

function summaryFor(strength: CorrelationResult["strength"], r: number): string {
  const value = r.toFixed(4);
  switch (strength) {
    case "STRONG_POSITIVE": return `Strong positive linear relationship (r = ${value}). The series tended to move in the same direction in this sample.`;
    case "MODERATE_POSITIVE": return `Moderate positive linear relationship (r = ${value}).`;
    case "WEAK_POSITIVE": return `Weak positive linear relationship (r = ${value}).`;
    case "NEAR_ZERO": return `Near-zero linear relationship (r = ${value}). No meaningful linear correlation in this sample.`;
    case "WEAK_NEGATIVE": return `Weak negative linear relationship (r = ${value}).`;
    case "MODERATE_NEGATIVE": return `Moderate negative linear relationship (r = ${value}).`;
    case "STRONG_NEGATIVE": return `Strong negative linear relationship (r = ${value}). The series tended to move in opposite directions in this sample.`;
  }
}

export function calculateCorrelation(input: CorrelationInput): CorrelationOutcome {
  const parsed = correlationInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const a = parseNumberSeries(parsed.data.seriesA);
  const b = parseNumberSeries(parsed.data.seriesB);
  const n = a.length;
  const meanA = a.reduce((s, v) => s + v, 0) / n;
  const meanB = b.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i++) {
    const av = a[i];
    const bv = b[i];
    if (av === undefined || bv === undefined) {
      return { ok: false, error: "Series values could not be read." };
    }
    const da = av - meanA;
    const db = bv - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  if (denA === 0 || denB === 0) {
    return { ok: false, error: "Correlation is undefined when a series has no variation (all values identical)." };
  }
  const correlation = num / Math.sqrt(denA * denB);
  const strength = strengthFor(correlation);
  return {
    ok: true,
    result: {
      labelA: parsed.data.labelA,
      labelB: parsed.data.labelB,
      count: n,
      correlation: roundTo(correlation, 6),
      strength,
      summary: summaryFor(strength, correlation),
      assumptions: [
        "Pearson correlation (r) is calculated only from the numbers you entered. No market data is fetched.",
        "r ranges from -1 to +1. Values near 0 mean weak/no linear relationship; values near ±1 mean strong linear relationship.",
        "Correlation describes this sample only. It is not stable, not causal, and not a trading signal. Past correlation can break down.",
        "Use aligned data (same period/timeframe and sampling method) for meaningful results.",
      ],
    },
  };
}
