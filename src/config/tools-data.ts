/**
 * Trading technology showcase data.
 *
 * AVAILABILITY HONESTY: a tool is only `available` when its functionality
 * exists and has been verified in the product. The trading journal, strategy
 * lab, AI tutor and the public calculators ship today; Market Lab and Market
 * Replay are still `coming-soon`. States: available | preview | coming-soon —
 * the marketing UI must never render a tool as available unless this data says
 * so truthfully.
 */

export type ToolAvailability = "available" | "preview" | "coming-soon";

export interface ToolFeature {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  benefits: readonly string[];
  availability: ToolAvailability;
  /** Who can use it today (or when it ships). */
  accessRequirement: string;
  /** Where an available tool actually lives. */
  href?: string;
}

export const TOOL_FEATURES: readonly ToolFeature[] = [
  {
    slug: "market-lab",
    name: "Market Lab",
    tagline: "Historical market replay for analysis drills",
    description:
      "Scrub historical price action bar by bar with the future hidden. Record your read of the market, then check it against what actually happened — deliberate practice for analysis, with no live money involved.",
    benefits: [
      "Bar-by-bar replay with future hidden",
      "Structured prediction and verification records",
      "Drill history that feeds your review statistics",
    ],
    availability: "coming-soon",
    accessRequirement:
      "Included with every account when it ships; historical data licensing is being evaluated",
  },
  {
    slug: "market-replay",
    name: "Market Replay",
    tagline: "Test executions on past sessions",
    description:
      "Replay complete sessions with realistic mechanics: place entries, manage stops and targets, and see how your decisions would have played out — clearly labeled as practice, never as real trading results.",
    benefits: [
      "Session-level replay with realistic execution",
      "Every execution logged to the journal automatically",
      "Practice results permanently separated from any live trading",
    ],
    availability: "coming-soon",
    accessRequirement: "Planned for paid tiers once the practice engine ships",
  },
  {
    slug: "trading-journal",
    name: "Trading Journal",
    tagline: "Review your process, not just your P&L",
    description:
      "A structured journal for setup, decision, emotion and outcome. Compliance tracking separates rule-following losses from rule-breaking wins — the distinction most journals hide.",
    benefits: [
      "Structured entries with compliance tracking",
      "Process statistics computed only from your own logged practice",
      "CSV import/export and chart screenshots",
    ],
    availability: "available",
    href: "/dashboard/journal",
    accessRequirement: "Manual journaling is free; advanced analytics are a Pro entitlement",
  },
  {
    slug: "risk-calculator",
    name: "Risk Calculator",
    tagline: "Position sizing as the default, not an afterthought",
    description:
      "Enter account size, risk percentage and stop distance; get the exact position size and monetary risk. Built to make prudent sizing the easiest path, with the math shown openly.",
    benefits: [
      "Instant position size from account risk and stop distance",
      "Pip value and risk-to-reward calculators",
      "The formula displayed — you learn the math while using it",
    ],
    availability: "available",
    href: "/tools/position-size",
    accessRequirement: "Free for every visitor, no account required",
  },
  {
    slug: "strategy-lab",
    name: "Strategy Lab",
    tagline: "Turn ideas into written, testable rules",
    description:
      "Document strategies as explicit if/then rule sets, attach them to journal trades, and track rule changes one variable at a time — the infrastructure for evidence-driven improvement.",
    benefits: [
      "Strategy specification templates (entry, risk, invalidation)",
      "Link trades and setups to the strategy that produced them",
      "Archive rather than delete so improvement stays traceable",
    ],
    availability: "available",
    href: "/dashboard/journal/strategies",
    accessRequirement: "Included with a free account's trading journal",
  },
  {
    slug: "ai-trading-tutor",
    name: "AI Trading Tutor",
    tagline: "Ask better questions about your own process",
    description:
      "Reviews your journal entries and study patterns, asks reflective questions, and points to lessons that address recurring mistakes. It will never predict markets, suggest live trades, or discuss position sizes for real-money accounts.",
    benefits: [
      "Journal-based review with reflective questions",
      "Pattern detection across your logged practice",
      "Lesson recommendations tied to observed mistakes",
    ],
    availability: "available",
    href: "/dashboard/tutor",
    accessRequirement: "Pro entitlement; usage is rate-limited and requires a configured AI provider",
  },
];
