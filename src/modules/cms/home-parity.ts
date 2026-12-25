import { FRAMEWORK_STEPS, RISK_PRINCIPLES } from "@/config/marketing-content";
import { cmsPageSchema, type CmsPageInput } from "@/modules/cms/schemas";

/**
 * One-time, parity-only import of the current static homepage into a CMS draft.
 * It mirrors the reviewed live homepage structure and uses only real slugs /
 * static reference content already present in the codebase. Never overwrites an
 * existing page and never auto-publishes.
 */
export const HOME_CMS_KEY = "home";

export function buildHomeCmsInput(): CmsPageInput {
  return cmsPageSchema.parse({
    key: HOME_CMS_KEY,
    title: "Home",
    status: "DRAFT",
    seo: {
      title: "Nazbeen Academy — Learn the market. Master your process.",
      description:
        "Structured Forex education with real practice tools: courses, learning paths, Market Lab replay, journal, and risk-first training. Education only, never financial advice.",
      canonicalPath: "/",
      noIndex: false,
    },
    blocks: [
      {
        type: "HERO",
        eyebrow: "Trading education built for discipline",
        heading: "Learn the market. Master your process.",
        description:
          "Build real trading skills through structured education, market analysis, practice, risk management and intelligent performance tracking.",
        primaryCtaLabel: "Start learning",
        primaryCtaHref: "/register",
        secondaryCtaLabel: "Explore the academy",
        secondaryCtaHref: "/academy",
      },
      {
        type: "PHILOSOPHY",
        eyebrow: "Learning philosophy",
        heading: "Education first. Risk first. Process always.",
        description:
          "Nazbeen Academy is built on the parts of trading that can actually be taught: understanding, structure and disciplined review.",
        items: [
          { title: "Understanding the market", description: "Mechanics first: how Forex actually works, what moves prices and why — so every concept you learn later has something solid underneath it.", icon: "compass" },
          { title: "Building a process", description: "Trading skill is a written, repeatable routine — analysis, decisions, records. We optimize for rules you can follow, not opinions you can't.", icon: "book-open" },
          { title: "Practicing without financial risk", description: "Historical replay and simulators let you make your expensive mistakes on data instead of on a live account. Practice is where errors belong.", icon: "shield" },
          { title: "Managing risk", description: "Position sizing, loss limits and drawdown awareness are taught before entries and indicators — they are what decide survival.", icon: "target" },
          { title: "Reviewing decisions", description: "A structured journal records what you actually did and why. Reviewed decisions, not lucky outcomes, are how a trader improves.", icon: "notebook-pen" },
        ],
      },
      {
        type: "LEARNING_FRAMEWORK",
        eyebrow: "The framework",
        heading: "Learn · Analyze · Practice · Review · Improve",
        description:
          "A closed loop. Each stage feeds the next, so improvement comes from your own reviewed evidence instead of luck.",
        steps: FRAMEWORK_STEPS.map((s) => ({
          title: s.title,
          headline: s.headline,
          description: s.description,
        })),
      },
      {
        type: "FEATURED_PATHS",
        eyebrow: "Learning paths",
        heading: "A path for every stage",
        description:
          "From your first currency pair to a fully documented strategy — each path is an ordered sequence of courses with a clear outcome.",
        pathSlugs: ["forex-foundations", "price-action-mastery", "risk-management-essentials"],
      },
      {
        type: "PLATFORM_FEATURES",
        eyebrow: "Trading technology",
        heading: "Tools that turn study into skill",
        description:
          "Built around the learning loop: practice decisions, record them, measure them, and refine the rules. Every tool is honest about what it is today.",
        items: [
          { title: "Market Lab", description: "Practice reading real historical EUR/USD candles across timeframes with drawing tools, indicators and guided drills.", href: "/tools/market-lab", icon: "chart-candlestick" },
          { title: "Market Replay", description: "Bar-by-bar historical replay with a decision journal, so you can practise decisions without hindsight.", href: "/tools/market-replay", icon: "route" },
          { title: "Trading Journal", description: "Log every practice trade, tag the setup, and review your own patterns over time.", href: "/tools/trading-journal", icon: "notebook-pen" },
          { title: "Risk Calculator", description: "Work out position size and risk before you place a trade — the boring maths that keeps you in the game.", href: "/tools/risk-calculator", icon: "shield" },
          { title: "Strategy Lab", description: "Write your rules down, version them, and track which setups you actually follow.", href: "/tools/strategy-lab", icon: "book-open" },
          { title: "AI Trading Tutor", description: "A calm study partner that explains concepts and helps you review decisions — never signals, never predictions.", href: "/tools/ai-trading-tutor", icon: "bot" },
        ],
      },
      {
        type: "RISK_PRINCIPLES",
        eyebrow: "Risk-first education",
        heading: "The first skill we teach is survival",
        description:
          "Foreign exchange is a high-risk arena where most retail participants lose money. Nazbeen Academy treats that fact as the starting point of the curriculum, not as a footnote.",
        items: RISK_PRINCIPLES.map((p) => ({ title: p.title, description: p.description })),
      },
      {
        type: "FREE_LEARNING",
        eyebrow: "Free learning",
        heading: "Start learning today, for free",
        description:
          "The resource library is open to everyone — original educational articles on the basics, structure, liquidity and risk. No account required to read.",
        resourceSlugs: ["understanding-currency-pairs", "market-structure-explained", "risk-management-importance"],
        ctaLabel: "Explore free resources",
        ctaHref: "/resources",
      },
      {
        type: "MEMBERSHIP_PREVIEW",
        eyebrow: "Membership",
        heading: "Learn for free. Go deeper when you’re ready.",
        description:
          "The free tier is genuinely useful on its own. Premium unlocks the full curriculum and the complete practice suite — no contracts, no hidden fees.",
        planSlugs: [],
      },
      {
        type: "FINAL_CTA",
        heading: "Your trading journey starts with understanding the market.",
        description:
          "Create a free account to track your learning progress, use the journal and strategy lab, and read the full resource library.",
        primaryCtaLabel: "Create Your Account",
        primaryCtaHref: "/register",
        secondaryCtaLabel: "Explore the Academy",
        secondaryCtaHref: "/academy",
      },
    ],
  });
}
