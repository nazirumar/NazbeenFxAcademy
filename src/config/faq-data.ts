/**
 * FAQ data (Phase 02) — categorized for /faq and reused on course detail
 * pages. Every answer states what is true today: enrollment, billing and
 * tools that do not exist yet are described as exactly that.
 */

export const FAQ_CATEGORIES = [
  {
    id: "forex-education",
    label: "Forex education",
  },
  {
    id: "getting-started",
    label: "Getting started",
  },
  {
    id: "courses",
    label: "Courses",
  },
  {
    id: "memberships",
    label: "Memberships",
  },
  {
    id: "trading-tools",
    label: "Trading tools",
  },
  {
    id: "risk",
    label: "Risk",
  },
  {
    id: "payments",
    label: "Payments",
  },
  {
    id: "account-support",
    label: "Account support",
  },
] as const;

export type FaqCategoryId = (typeof FAQ_CATEGORIES)[number]["id"];

export interface FaqItem {
  question: string;
  answer: string;
  category: FaqCategoryId;
  /** Marked true to feature in the homepage FAQ preview. */
  featured?: boolean;
}

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    question: "Does Nazbeen Academy promise trading profits?",
    answer:
      "No — explicitly not. Trading foreign exchange is high-risk and most retail traders lose money. The platform teaches process, risk management and disciplined review. Anyone promising you guaranteed returns is a warning sign, not a feature.",
    category: "forex-education",
    featured: true,
  },
  {
    question: "Is trading education the same as financial advice?",
    answer:
      "No. Education explains concepts, mechanics and process. It never tells you what to trade, when, or with what size. Nazbeen Academy also does not sell signals, bots or managed accounts.",
    category: "forex-education",
    featured: true,
  },
  {
    question: "Do I need trading experience to start?",
    answer:
      "No. Forex Foundations and Risk Management Essentials assume zero prior knowledge and are part of the free tier. If you already trade, the analysis and strategy tracks help you formalize what you currently do by feel.",
    category: "getting-started",
    featured: true,
  },
  {
    question: "How do I create an account?",
    answer:
      "Use the Get Started button or the register page. A free account needs only your name, email and a password — no card is ever requested to create one.",
    category: "getting-started",
  },
  {
    question: "When do courses actually start?",
    answer:
      "Now. Courses run on the live engine — lessons, quizzes and progress tracking are available, and published courses can be enrolled in immediately. Tracks whose lessons are not published yet are visibly marked in review, and nothing is enrolled before that.",
    category: "courses",
    featured: true,
  },
  {
    question: "Are the courses live or self-paced?",
    answer:
      "Self-paced. Courses are structured into modules with checkpoints, so you can study around your schedule and repeat drills as often as needed.",
    category: "courses",
  },
  {
    question: "Will courses include quizzes and assessments?",
    answer:
      "Yes — checkpoint quizzes are part of the curriculum, alongside chart-markup drills and journal assignments rather than multiple-choice-only testing.",
    category: "courses",
  },
  {
    question: "Is there a free plan?",
    answer:
      "Yes. The Free plan includes an account, the learning dashboard, foundation lessons, the free tools (including the risk and position-size calculators) and the resource library. It stays free — no card required.",
    category: "memberships",
    featured: true,
  },
  {
    question: "What does Pro cost?",
    answer:
      "Pro is billed monthly in NGN. The current price is always shown on the pricing page and confirmed on Paystack's secure page before any charge. The price comes from the platform's own plan records — it is never invented or hidden until the last step.",
    category: "memberships",
  },
  {
    question: "Can I cancel a subscription?",
    answer:
      "Yes. Cancelling stops future renewals, and access continues until the end of the period you already paid for — it is never cut mid-period. The free plan remains available as a downgrade path.",
    category: "memberships",
  },
  {
    question: "Which trading tools are available now?",
    answer:
      "The position-size, pip and risk/reward calculators, the session clock and the economic calendar are live and free. Market Lab and Market Replay are live in the dashboard, built on real historical EUR/USD candles with a practice balance only. The trading journal, Strategy Lab and AI tutor are available in the dashboard (AI answers additionally need Pro and a configured provider), and the tools page labels every item with its real state.",
    category: "trading-tools",
    featured: true,
  },
  {
    question: "Will the AI tutor give me trade signals?",
    answer:
      "Never. The AI tutor reviews your journal and study habits and asks better questions. Signal-selling is the opposite of what this academy teaches.",
    category: "trading-tools",
  },
  {
    question: "Is trading Forex risky?",
    answer:
      "Yes — very. Leverage amplifies losses as much as gains, and most retail traders lose money. Read the risk disclosure before creating an account, and only ever risk money you can afford to lose entirely.",
    category: "risk",
    featured: true,
  },
  {
    question: "Do simulated results match live trading?",
    answer:
      "No. Simulated and historical practice lacks execution frictions, slippage and the emotional weight of real money. Practice performance is a learning metric, never a prediction of live results.",
    category: "risk",
  },
  {
    question: "Do I have to pay anything now?",
    answer:
      "The Free plan costs nothing and no card is requested to create an account. Pro is optional and billed monthly through Paystack; you only pay if you choose to subscribe, and the amount is confirmed before you pay.",
    category: "payments",
    featured: true,
  },
  {
    question: "I forgot my password — what do I do?",
    answer:
      "Use the “Forgot password” link on the login page. A single-use reset link is emailed to you and expires shortly; using it invalidates every existing session. If email delivery is not configured for this deployment, the page tells you so honestly instead of pretending a message was sent.",
    category: "account-support",
  },
  {
    question: "How do I delete my account?",
    answer:
      "Signed-in members can delete their account from Dashboard → Settings → Delete account. It requires a verified email and permanently removes your account and associated learning data.",
    category: "account-support",
  },
];

/** FAQ items for a category, in definition order. */
export function faqByCategory(category: FaqCategoryId): FaqItem[] {
  return FAQ_ITEMS.filter((item) => item.category === category);
}

export const FEATURED_FAQS: readonly FaqItem[] = FAQ_ITEMS.filter((item) => item.featured);
