/**
 * Trading technology showcase data (Phase 02).
 *
 * AVAILABILITY HONESTY: none of these tools ship until their actual
 * functionality exists and has been verified in the product. Every tool is
 * therefore `coming-soon` in this phase. States: available | preview |
 * coming-soon — the marketing UI must never render a tool as available
 * unless this data says so truthfully.
 */

export type ToolAvailability = "available" | "preview" | "coming-soon";

export interface ToolFeature {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  benefits: readonly string[];
  availability: ToolAvailability;
  /** Who will be able to use it when it ships. */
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
      "Exports for external review",
    ],
    availability: "coming-soon",
    accessRequirement: "Manual journal planned for free accounts; analytics for paid tiers",
  },
  {
    slug: "risk-calculator",
    name: "Risk Calculator",
    tagline: "Position sizing as the default, not an afterthought",
    description:
      "Enter account size, risk percentage and stop distance; get the exact position size and monetary risk. Built to make prudent sizing the easiest path, with the math shown openly.",
    benefits: [
      "Instant position size from account risk and stop distance",
      "Exposure warnings for correlated stacking",
      "The formula displayed — you learn the math while using it",
    ],
    availability: "available",
    href: "/tools/position-size",
    accessRequirement: "Planned to be free for every account from day one of availability",
  },
  {
    slug: "strategy-lab",
    name: "Strategy Lab",
    tagline: "Turn ideas into written, testable rules",
    description:
      "Document strategies as explicit if/then rule sets, attach replay drill results, and track rule changes one variable at a time — the infrastructure for evidence-driven improvement.",
    benefits: [
      "Strategy specification templates (entry, risk, invalidation)",
      "Linked replay-drill evidence per rule set",
      "Change history so improvement is traceable",
    ],
    availability: "coming-soon",
    accessRequirement: "Planned for paid tiers",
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
    availability: "coming-soon",
    accessRequirement:
      "Planned for paid tiers, with usage limits; provider configuration already prepared",
  },
];
