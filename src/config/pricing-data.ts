/**
 * Membership plan data (Phase 02).
 *
 * PRICE HONESTY: only the free plan has a final price ($0). Paid-tier prices
 * are deliberately `null` — they will be announced before the billing phase
 * opens, and never invented here. There is no checkout anywhere on the site
 * because payments are not implemented.
 */

export interface PricingPlan {
  id: string;
  name: string;
  /** Final monthly price in USD; null = to be announced. */
  priceMonthlyUsd: number | null;
  blurb: string;
  features: readonly { text: string; included: boolean }[];
  cta: { label: string; href: string; enabled: boolean };
  highlight?: boolean;
  footnote?: string;
}

export const PRICING_PLANS: readonly PricingPlan[] = [
  {
    id: "free",
    name: "Free",
    priceMonthlyUsd: 0,
    blurb: "Everything you need to start learning seriously — free, no card, forever.",
    features: [
      { text: "Account and learning dashboard", included: true },
      { text: "Foundation lessons (as released)", included: true },
      { text: "Basic learning progress tracking", included: true },
      { text: "Selected free tools when they ship (risk calculator)", included: true },
      { text: "Free resource library and articles", included: true },
      { text: "Premium courses and learning paths", included: false },
      { text: "Journal analytics and AI review", included: false },
    ],
    cta: { label: "Create free account", href: "/register", enabled: true },
  },
  {
    id: "pro",
    name: "Pro",
    priceMonthlyUsd: null,
    blurb:
      "The full curriculum and every practice tool, at a price announced before enrollment opens.",
    features: [
      { text: "Everything in Free", included: true },
      { text: "All premium courses and learning paths", included: true },
      { text: "Market Lab, Market Replay and full journal", included: true },
      { text: "Journal analytics and exports", included: true },
      { text: "Strategy Lab and AI learning tools", included: true },
      { text: "Practice features as they are released", included: true },
    ],
    cta: { label: "Enrollment opens with billing", href: "/faq#memberships", enabled: false },
    highlight: true,
    footnote:
      "Price to be announced before subscriptions open — founding members will be notified in advance.",
  },
  {
    id: "mentorship",
    name: "Mentorship",
    priceMonthlyUsd: null,
    blurb:
      "A future optional plan: everything in Pro plus structured human feedback on your process.",
    features: [
      { text: "Everything in Pro", included: true },
      { text: "Monthly journal review by a mentor", included: true },
      { text: "Small-group market breakdown sessions", included: true },
      { text: "Priority AI tutor reviews", included: true },
    ],
    cta: { label: "Not yet available", href: "/faq#memberships", enabled: false },
    footnote:
      "Scope and price will be defined before this plan opens. It is listed for transparency, not sold today.",
  },
];

/** Comparison rows for the pricing table — grounded in the plan data above. */
export const PRICING_COMPARISON: readonly {
  feature: string;
  free: boolean;
  pro: boolean;
  mentorship: boolean;
}[] = [
  { feature: "Account & learning dashboard", free: true, pro: true, mentorship: true },
  { feature: "Free resource library", free: true, pro: true, mentorship: true },
  { feature: "Foundation lessons", free: true, pro: true, mentorship: true },
  { feature: "Risk calculator (when tools ship)", free: true, pro: true, mentorship: true },
  { feature: "Premium courses & learning paths", free: false, pro: true, mentorship: true },
  { feature: "Market Lab historical replay", free: false, pro: true, mentorship: true },
  { feature: "Market Replay practice sessions", free: false, pro: true, mentorship: true },
  { feature: "Full trading journal", free: false, pro: true, mentorship: true },
  { feature: "Journal analytics & exports", free: false, pro: true, mentorship: true },
  { feature: "Strategy Lab", free: false, pro: true, mentorship: true },
  { feature: "AI tutor reviews", free: false, pro: true, mentorship: true },
  { feature: "Mentor journal review", free: false, pro: false, mentorship: true },
  { feature: "Small-group market sessions", free: false, pro: false, mentorship: true },
];

export function formatPlanPrice(plan: PricingPlan): string {
  if (plan.priceMonthlyUsd === 0) return "Free";
  if (plan.priceMonthlyUsd === null) return "TBA";
  return `$${plan.priceMonthlyUsd}/mo`;
}
