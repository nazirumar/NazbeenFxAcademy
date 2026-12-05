/**
 * Static marketing plan copy (the homepage preview and the pricing
 * comparison table). It intentionally holds no live price: the real amounts,
 * promotional windows and checkout state live in the MembershipPlan records and
 * are read by `/pricing` and `/checkout`. When a paid tier has no configured
 * price this data says so instead of inventing one.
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
      "The full curriculum, trading journal and Pro learning tools, billed monthly through Paystack.",
    features: [
      { text: "Everything in Free", included: true },
      { text: "All premium courses and learning paths", included: true },
      { text: "Trading journal, analytics and exports", included: true },
      { text: "Strategy Lab and AI tutor", included: true },
      { text: "Market Lab and Market Replay (when released)", included: false },
    ],
    cta: { label: "See live pricing & subscribe", href: "/pricing", enabled: true },
    highlight: true,
    footnote:
      "The current price and Paystack checkout are on the pricing page; amounts come from the platform's own plan records.",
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
  if (plan.priceMonthlyUsd === null) return "See pricing page";
  return `$${plan.priceMonthlyUsd}/mo`;
}
