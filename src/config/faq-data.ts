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
      "No. Forex Foundations and Risk Management Essentials assume zero prior knowledge and are planned as free courses. If you already trade, the analysis and strategy tracks help you formalize what you currently do by feel.",
    category: "getting-started",
    featured: true,
  },
  {
    question: "How do I create an account?",
    answer:
      "Use the Get Started button or the register page. A free account needs only your name, email and a password — no card is requested at any point in this phase.",
    category: "getting-started",
  },
  {
    question: "When do courses actually start?",
    answer:
      "The course engine (lessons, video, quizzes, progress) ships in an upcoming build phase. The academy catalog you see today is the committed planned curriculum; nothing is sold or enrolled before lessons exist.",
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
      "Yes — checkpoint quizzes are part of the planned curriculum, alongside chart-markup drills and journal assignments rather than multiple-choice-only testing.",
    category: "courses",
  },
  {
    question: "Is there a free plan?",
    answer:
      "Yes. The Free plan includes an account, the learning dashboard, foundation lessons as they are released, selected free tools (the risk calculator ships free) and the resource library. It stays free — no card required.",
    category: "memberships",
    featured: true,
  },
  {
    question: "What will Pro cost?",
    answer:
      "The price is not finalized and we will not invent one. It will be announced before subscriptions open, with advance notice to existing members. There is no way to pay anything in this phase.",
    category: "memberships",
  },
  {
    question: "Can I cancel a subscription later?",
    answer:
      "Cancellation terms will be published with the billing phase, before any payment is possible. The plan is simple: no lock-in mechanics, cancellation effective at period end, and the free plan always available as a downgrade path.",
    category: "memberships",
  },
  {
    question: "Are the trading tools available now?",
    answer:
      "No. Market Lab, Market Replay, the full journal, Strategy Lab and the AI tutor are all marked Coming Soon on the tools page. The risk calculator will be the first tool released and will be free.",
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
      "No. Billing is not implemented, no checkout exists, and no card is requested. Payments arrive only together with the subscriptions phase.",
    category: "payments",
    featured: true,
  },
  {
    question: "I forgot my password — what do I do?",
    answer:
      "The password-reset flow ships together with the email phase. Until then, keep your credentials safe; if you lose access, contact the platform operator through the contact page.",
    category: "account-support",
  },
  {
    question: "How do I delete my account?",
    answer:
      "Account self-service management arrives with later phases. For now, use the contact page and the operator can remove your account and data.",
    category: "account-support",
  },
];

/** FAQ items for a category, in definition order. */
export function faqByCategory(category: FaqCategoryId): FaqItem[] {
  return FAQ_ITEMS.filter((item) => item.category === category);
}

export const FEATURED_FAQS: readonly FaqItem[] = FAQ_ITEMS.filter((item) => item.featured);
