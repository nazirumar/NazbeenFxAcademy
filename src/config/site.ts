export const SITE = {
  name: "Nazbeen Academy",
  shortName: "Nazbeen",
  tagline: "Learn the market. Master your process.",
  description:
    "Nazbeen Academy is a structured Forex education platform — courses, learning paths, market analysis practice, a trading simulator, journaling and risk-management tools. Built for discipline, not hype.",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  /**
   * Responsible-trading disclaimer shown on public pages. We never promise
   * profits, guaranteed returns, or trading success.
   */
  riskDisclaimer:
    "Nazbeen Academy provides education only. Nothing on this platform is financial advice, and trading foreign exchange carries a high risk of loss. We never promise profits, guaranteed returns, or trading success.",
} as const;

export type SiteConfig = typeof SITE;
