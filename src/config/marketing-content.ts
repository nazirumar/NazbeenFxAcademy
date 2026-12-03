/**
 * Homepage-specific marketing content (Phase 02).
 * Course/path/tool/plan/FAQ data lives in its own typed modules:
 * academy-data.ts, resources-data.ts, tools-data.ts, pricing-data.ts, faq-data.ts.
 *
 * Honesty rules carried over from Phase 01A: no testimonials, user counts,
 * performance numbers, revenue statistics or fabricated anything.
 */

export type Availability = "live" | "in-development";

export interface FrameworkStep {
  id: string;
  title: string;
  headline: string;
  description: string;
}

/** The five-step learning framework (homepage section 3). */
export const FRAMEWORK_STEPS: readonly FrameworkStep[] = [
  {
    id: "learn",
    title: "Learn",
    headline: "Structured lessons and education",
    description:
      "Build understanding in the right order — market basics, price behavior, risk and execution — through sequenced lessons with clear objectives and checkpoints.",
  },
  {
    id: "analyze",
    title: "Analyze",
    headline: "Understand structure and price behavior",
    description:
      "Study real market context: map structure, mark levels and read price behavior through guided breakdowns until analysis becomes a repeatable routine.",
  },
  {
    id: "practice",
    title: "Practice",
    headline: "Train on simulators and historical replay",
    description:
      "Replay past markets and practice execution with realistic mechanics. Make your expensive mistakes on historical data, not on a live account.",
  },
  {
    id: "review",
    title: "Review",
    headline: "Analyze decisions and journal performance",
    description:
      "Log every practice decision — setup, reasoning, emotion, outcome — and review it against your own rules instead of trusting memory.",
  },
  {
    id: "improve",
    title: "Improve",
    headline: "Build a repeatable, disciplined process",
    description:
      "Change one variable at a time, guided by evidence from your own journal and drills — so improvement compounds instead of drifting.",
  },
] as const;

export interface RiskPrinciple {
  title: string;
  description: string;
}

/** Risk-first education section (homepage section 7). */
export const RISK_PRINCIPLES: readonly RiskPrinciple[] = [
  {
    title: "Risk per trade",
    description:
      "Decide — in a calm moment — the maximum percentage of your account any single idea may lose. Most learning traders settle between 0.5% and 1%.",
  },
  {
    title: "Capital protection",
    description:
      "Survival comes before profit. Daily loss limits and a maximum total drawdown force you to stop while your decisions are still good.",
  },
  {
    title: "Position sizing",
    description:
      "Size is computed from the stop distance, never from conviction. Wider stop means smaller position — the same math, applied every time.",
  },
  {
    title: "Drawdown awareness",
    description:
      "Losses compound asymmetrically: a 50% drawdown needs a 100% gain to recover. Knowing the table changes how seriously you take sizing.",
  },
  {
    title: "Trading psychology",
    description:
      "Tilt, revenge trading and overconfidence end more careers than bad entries. Process and journaling keep emotions observable instead of in charge.",
  },
  {
    title: "Strategy testing",
    description:
      "No idea earns real money until it has survived historical testing and honest sample sizes. Evidence first, confidence second.",
  },
  {
    title: "Realistic expectations",
    description:
      "Trading is hard, most retail traders lose money, and there is no honest shortcut. Learning is measured in months of disciplined practice, not days.",
  },
] as const;

export interface TransparencyCommitment {
  commitment: string;
}

/** "What we will never do" — used on the homepage and about page. */
export const TRANSPARENCY_COMMITMENTS: readonly TransparencyCommitment[] = [
  { commitment: "Sell trade signals, bots or managed accounts" },
  { commitment: "Promise profits, returns or “guaranteed” outcomes" },
  { commitment: "Show fake win rates, fabricated equity curves or rented sports cars" },
  { commitment: "Present sample data as real student results" },
  { commitment: "Rush you into a live account before you have practiced" },
] as const;
