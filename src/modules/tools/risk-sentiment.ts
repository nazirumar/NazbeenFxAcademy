import { z } from "zod";
import { roundTo } from "@/modules/tools/position-size";

/**
 * Risk-on / risk-off checklist meter.
 *
 * This is NOT live market sentiment data and NOT a trading signal. The user
 * selects the current state of common macro/risk indicators they observe, and
 * the tool computes a transparent score from those inputs. Unknown inputs are
 * excluded from scoring.
 */

export const indicatorStateSchema = z.enum(["RISK_ON", "RISK_OFF", "NEUTRAL", "UNKNOWN"]);
export type IndicatorState = z.infer<typeof indicatorStateSchema>;

export const riskSentimentInputSchema = z.object({
  equities: indicatorStateSchema,
  highYieldVsBonds: indicatorStateSchema,
  usdSafeHaven: indicatorStateSchema,
  yenSafeHaven: indicatorStateSchema,
  gold: indicatorStateSchema,
  volatility: indicatorStateSchema,
  oilGrowth: indicatorStateSchema,
  emergingMarkets: indicatorStateSchema,
});

export type RiskSentimentInput = z.infer<typeof riskSentimentInputSchema>;

export interface IndicatorDefinition {
  key: keyof RiskSentimentInput;
  label: string;
  description: string;
  /** How to interpret a RISK_ON selection for this indicator. */
  riskOnMeaning: string;
  /** How to interpret a RISK_OFF selection for this indicator. */
  riskOffMeaning: string;
}

export const RISK_SENTIMENT_INDICATORS: readonly IndicatorDefinition[] = [
  {
    key: "equities",
    label: "Equities (stock indices)",
    description: "Broad stock indices such as S&P 500 / global equities.",
    riskOnMeaning: "Rising / strong demand",
    riskOffMeaning: "Falling / risk aversion",
  },
  {
    key: "highYieldVsBonds",
    label: "High-yield vs safe bonds",
    description: "Relative appetite for higher-yield credit versus government bonds.",
    riskOnMeaning: "High-yield outperforming / spreads tightening",
    riskOffMeaning: "Flight to government bonds / spreads widening",
  },
  {
    key: "usdSafeHaven",
    label: "USD safe-haven demand",
    description: "US dollar behavior when fear rises (often strengthens in risk-off).",
    riskOnMeaning: "USD weak / safe-haven demand easing",
    riskOffMeaning: "USD strong / safe-haven demand rising",
  },
  {
    key: "yenSafeHaven",
    label: "JPY safe-haven demand",
    description: "Japanese yen behavior (often strengthens in risk-off).",
    riskOnMeaning: "JPY weak / carry appetite",
    riskOffMeaning: "JPY strong / safe-haven demand rising",
  },
  {
    key: "gold",
    label: "Gold",
    description: "Gold can attract safe-haven flows (context-dependent).",
    riskOnMeaning: "Gold weak / less defensive demand",
    riskOffMeaning: "Gold strong / defensive demand rising",
  },
  {
    key: "volatility",
    label: "Volatility (e.g. VIX)",
    description: "Expected volatility / fear gauge.",
    riskOnMeaning: "Volatility falling / calm market",
    riskOffMeaning: "Volatility rising / fear increasing",
  },
  {
    key: "oilGrowth",
    label: "Growth-sensitive commodities (e.g. oil)",
    description: "Commodities linked to growth expectations (context-dependent).",
    riskOnMeaning: "Rising / growth optimism",
    riskOffMeaning: "Falling / growth concern",
  },
  {
    key: "emergingMarkets",
    label: "Emerging markets / AUD-style risk FX",
    description: "Risk-sensitive currencies/markets (context-dependent).",
    riskOnMeaning: "Strengthening / risk appetite",
    riskOffMeaning: "Weakening / capital moving to safety",
  },
] as const;

export type RiskSentimentLabel = "RISK_ON" | "RISK_OFF" | "MIXED" | "INSUFFICIENT_INPUT";

export interface RiskSentimentResult {
  score: number; // -100..100
  label: RiskSentimentLabel;
  knownCount: number;
  totalCount: number;
  riskOnCount: number;
  riskOffCount: number;
  neutralCount: number;
  unknownCount: number;
  summary: string;
  assumptions: string[];
}

export function calculateRiskSentiment(input: RiskSentimentInput): RiskSentimentResult {
  const values = RISK_SENTIMENT_INDICATORS.map((d) => input[d.key]);
  const totalCount = values.length;
  let riskOnCount = 0;
  let riskOffCount = 0;
  let neutralCount = 0;
  let unknownCount = 0;
  for (const v of values) {
    if (v === "RISK_ON") riskOnCount++;
    else if (v === "RISK_OFF") riskOffCount++;
    else if (v === "NEUTRAL") neutralCount++;
    else unknownCount++;
  }
  const knownCount = totalCount - unknownCount;
  // Score: (+1 for risk-on, -1 for risk-off, 0 for neutral) averaged over known inputs.
  const raw = values.reduce((sum, v) => sum + (v === "RISK_ON" ? 1 : v === "RISK_OFF" ? -1 : 0), 0);
  const score = knownCount === 0 ? 0 : roundTo((raw / knownCount) * 100, 2);

  let label: RiskSentimentLabel;
  if (knownCount < 3) {
    label = "INSUFFICIENT_INPUT";
  } else if (score >= 25) {
    label = "RISK_ON";
  } else if (score <= -25) {
    label = "RISK_OFF";
  } else {
    label = "MIXED";
  }

  const summary =
    label === "INSUFFICIENT_INPUT"
      ? "Not enough inputs selected. Choose the state of at least 3 indicators to see a calculated score."
      : label === "RISK_ON"
        ? "The inputs you selected lean risk-on (higher appetite for risk) based on this checklist."
        : label === "RISK_OFF"
          ? "The inputs you selected lean risk-off (defensive / safe-haven preference) based on this checklist."
          : "The inputs you selected are mixed. No clear risk-on or risk-off tilt from this checklist.";

  return {
    score,
    label,
    knownCount,
    totalCount,
    riskOnCount,
    riskOffCount,
    neutralCount,
    unknownCount,
    summary,
    assumptions: [
      "Educational checklist only. This is calculated from the indicator states you selected, not from live market data.",
      "Not investment advice, not a signal, and not a prediction. Markets can disagree and relationships can change.",
      "Each known indicator contributes +1 (risk-on), -1 (risk-off), or 0 (neutral). Unknown indicators are excluded.",
      "Use real market data and your own analysis before making decisions; this tool only summarizes your inputs.",
    ],
  };
}
