/**
 * Academy content — typed sample data (Phase 02).
 *
 * HONESTY CONTRACT: the course engine does not exist yet (a later build
 * phase), so every course here is planned curriculum, marked
 * `status: "in-development"`. Lesson counts and durations are the planned
 * curriculum scope — never presented as published lessons, and no
 * enrollment counts, ratings, reviews or instructor credentials are
 * invented. When the course engine ships, this file becomes seed/reference
 * data for database-backed content.
 */

export const COURSE_CATEGORIES = [
  "Foundations",
  "Price Action",
  "Smart Money Concepts",
  "ICT",
  "Risk Management",
  "Strategy Development",
] as const;

export type CourseCategory = (typeof COURSE_CATEGORIES)[number];

export const COURSE_DIFFICULTIES = ["Beginner", "Intermediate", "Advanced"] as const;

export type CourseDifficulty = (typeof COURSE_DIFFICULTIES)[number];

export type CourseAccess = "free" | "premium";

export interface CourseModule {
  title: string;
  lessons: readonly string[];
}

export interface CourseFaq {
  question: string;
  answer: string;
}

export interface Course {
  slug: string;
  title: string;
  description: string;
  difficulty: CourseDifficulty;
  category: CourseCategory;
  /** Which plan will include this course once enrollment exists. */
  access: CourseAccess;
  /** Planned curriculum scope in hours (self-paced estimate). */
  plannedDurationHours: number;
  plannedLessonCount: number;
  outcomes: readonly string[];
  prerequisites: readonly string[];
  /** Preview of the planned curriculum — not published lessons yet. */
  modules: readonly CourseModule[];
  relatedSlugs: readonly string[];
  faqs: readonly CourseFaq[];
}

export const COURSES: readonly Course[] = [
  {
    slug: "forex-foundations",
    title: "Forex Foundations",
    description:
      "Start from zero: what the Forex market is, how currency pairs are quoted, what actually moves exchange rates, and how to read a price chart without indicator-first thinking.",
    difficulty: "Beginner",
    category: "Foundations",
    access: "free",
    plannedDurationHours: 6,
    plannedLessonCount: 18,
    outcomes: [
      "Explain how the decentralized Forex market and its sessions work",
      "Read currency pair quotes, spreads and pip values confidently",
      "Identify what drives exchange rates: interest rates, data, sentiment",
      "Read raw price charts and timeframes without indicator clutter",
      "Open and navigate a demo platform correctly before any live money",
    ],
    prerequisites: [
      "No trading experience required",
      "Curiosity and patience — this course assumes zero prior knowledge",
    ],
    modules: [
      {
        title: "The market itself",
        lessons: [
          "What Forex is (and what it is not)",
          "Major pairs, crosses and exotics",
          "Market sessions and liquidity across the day",
          "Who trades Forex and why it matters to you",
        ],
      },
      {
        title: "Reading quotes and prices",
        lessons: [
          "Pips, lots and quote conventions",
          "Spreads, swaps and the real cost of trading",
          "Candlesticks and timeframes without the mysticism",
        ],
      },
      {
        title: "What moves prices",
        lessons: [
          "Interest rates and central bank expectations",
          "Economic data that consistently moves majors",
          "Risk-on / risk-off in plain language",
        ],
      },
    ],
    relatedSlugs: ["risk-management-essentials", "price-action-mastery"],
    faqs: [
      {
        question: "Is this course really free?",
        answer:
          "Forex Foundations is planned as part of the free tier. Enrollment opens when the course engine ships — nothing is charged before then.",
      },
      {
        question: "Do I need a live trading account?",
        answer:
          "No — and you should not open one yet. Everything in this course is studied on charts and a demo platform.",
      },
    ],
  },
  {
    slug: "price-action-mastery",
    title: "Price Action Mastery",
    description:
      "Learn to read raw price: market structure, trend and range behavior, support and resistance that holds up, and candle context — without indicator soup.",
    difficulty: "Intermediate",
    category: "Price Action",
    access: "premium",
    plannedDurationHours: 9,
    plannedLessonCount: 24,
    outcomes: [
      "Map swing structure and distinguish trend from range conditions",
      "Draw support and resistance zones with rules, not vibes",
      "Read candle formations in context instead of in isolation",
      "Build multi-timeframe top-down analysis into a repeatable routine",
      "Mark up charts before executing — and stick to the markup",
    ],
    prerequisites: [
      "Forex Foundations or equivalent basic knowledge",
      "Comfort with candlestick charts and timeframes",
    ],
    modules: [
      {
        title: "Market structure",
        lessons: [
          "Swings, highs and lows: defining structure objectively",
          "Trend, range and transition states",
          "Break of structure vs. liquidity sweeps",
        ],
      },
      {
        title: "Levels that matter",
        lessons: [
          "Drawing zones with a written rule set",
          "Fresh vs. tested levels and why it changes behavior",
          "Confluence without confluence-paralysis",
        ],
      },
      {
        title: "Reading candles in context",
        lessons: [
          "Momentum, rejection and indecision — by location",
          "Pin bars, engulfing candles and failed follow-through",
          "Timing entries from context, not from signals",
        ],
      },
    ],
    relatedSlugs: ["smart-money-concepts", "strategy-development-lab"],
    faqs: [
      {
        question: "Will this course give me entry signals?",
        answer:
          "No. It teaches you to read price yourself — signals are the opposite of what a skills-based education can offer.",
      },
      {
        question: "Which sessions does the material cover?",
        answer:
          "Examples concentrate on London and New York sessions where Forex liquidity is highest, with comparison drills for Asian-session behavior.",
      },
    ],
  },
  {
    slug: "smart-money-concepts",
    title: "Smart Money Concepts",
    description:
      "A structured study of SMC terminology and logic: liquidity, order blocks, breakers and premium/discount — separated from hype, with rules you can actually test.",
    difficulty: "Advanced",
    category: "Smart Money Concepts",
    access: "premium",
    plannedDurationHours: 10,
    plannedLessonCount: 22,
    outcomes: [
      "Define liquidity pools, sweeps and inducement in precise terms",
      "Locate and validate order blocks with a written checklist",
      "Apply premium/discount and dealing ranges to trade location",
      "Separate testable SMC claims from unfalsifiable storytelling",
      "Convert SMC ideas into rules ready for historical testing",
    ],
    prerequisites: [
      "Price Action Mastery or solid structure-reading skills",
      "Willingness to test concepts historically before believing them",
    ],
    modules: [
      {
        title: "Liquidity, properly defined",
        lessons: [
          "Buy-side and sell-side liquidity maps",
          "Sweeps, stop runs and failed breaks",
          "Inducement and entry-quality traps",
        ],
      },
      {
        title: "Institutional footprint concepts",
        lessons: [
          "Order blocks: definition, validation, mitigation",
          "Fair value gaps and imbalance mechanics",
          "Breaker blocks and liquidity voids",
        ],
      },
      {
        title: "From concept to testable rule",
        lessons: [
          "Writing SMC setups as explicit if/then rules",
          "Dealing ranges and premium/discount framing",
          "What the historical evidence does and does not support",
        ],
      },
    ],
    relatedSlugs: ["ict-concepts", "price-action-mastery"],
    faqs: [
      {
        question: "Is SMC presented as a guaranteed strategy?",
        answer:
          "No. The course presents the concepts, their logic and how to test them. Any educator claiming guaranteed SMC profitability is selling, not teaching.",
      },
      {
        question: "Do I need the ICT course first?",
        answer:
          "No. Smart Money Concepts is self-contained; the dedicated ICT course goes deeper into that specific model's terminology and timing.",
      },
    ],
  },
  {
    slug: "ict-concepts",
    title: "ICT Concepts",
    description:
      "The Inner Circle Trader model, taught carefully: power of three, killzones, silver bullet windows, PD arrays — with historical drills and honest caveats.",
    difficulty: "Advanced",
    category: "ICT",
    access: "premium",
    plannedDurationHours: 10,
    plannedLessonCount: 21,
    outcomes: [
      "Explain accumulation–manipulation–distribution (power of three) on real charts",
      "Use killzone timing as a filter, not a magic clock",
      "Build a top-down PD-array checklist for trade selection",
      "Run historical replay drills on specific ICT setups",
      "Document which ICT ideas survived testing — and which did not",
    ],
    prerequisites: [
      "Smart Money Concepts or equivalent vocabulary",
      "Comfort with multi-timeframe analysis",
    ],
    modules: [
      {
        title: "The model and its vocabulary",
        lessons: [
          "Power of three on daily and intraday charts",
          "Killzones and session timing in practice",
          "Optimal trade entry and Fibonacci framing",
        ],
      },
      {
        title: "PD arrays and trade selection",
        lessons: [
          "Dispality, liquidity voids and rebalance arrays",
          "Silver bullet windows: rules and limitations",
          "Building a top-down checklist you can defend",
        ],
      },
      {
        title: "Testing the model honestly",
        lessons: [
          "Replay drills: mark, predict, verify",
          "Journaling ICT setups for review",
          "Reading the evidence without wishful thinking",
        ],
      },
    ],
    relatedSlugs: ["smart-money-concepts", "strategy-development-lab"],
    faqs: [
      {
        question: "Do I need to pay for external ICT material?",
        answer:
          "No. The course teaches the model's concepts directly with original material and notes where the source material can be studied.",
      },
      {
        question: "Is the ICT model presented as fact or as a framework?",
        answer:
          "As a framework with specific, testable claims. The course emphasizes separating descriptive labels from verifiable edge — and testing before trusting.",
      },
    ],
  },
  {
    slug: "risk-management-essentials",
    title: "Risk Management Essentials",
    description:
      "The course that decides survival: risk-per-trade math, position sizing, stop placement, drawdown control and the psychology of losing well.",
    difficulty: "Beginner",
    category: "Risk Management",
    access: "free",
    plannedDurationHours: 5,
    plannedLessonCount: 14,
    outcomes: [
      "Size positions from account risk, not from feelings",
      "Place stops based on structure and volatility, not round numbers",
      "Understand drawdown math — and why recovery gets harder",
      "Set daily and total loss limits before trading, not during",
      "Recognize tilt patterns and step away mechanically",
    ],
    prerequisites: ["No prior trading experience required"],
    modules: [
      {
        title: "The math of survival",
        lessons: [
          "Risk per trade: choosing and defending your percentage",
          "Position sizing formula walkthrough with examples",
          "Leverage: what it amplifies (both directions)",
        ],
      },
      {
        title: "Stops and exposure",
        lessons: [
          "Structural stops vs. arbitrary stops",
          "Correlated exposure and hidden risk stacking",
          "Drawdown curves and recovery math",
        ],
      },
      {
        title: "Behavior under loss",
        lessons: [
          "Daily loss limits and the discipline to stop",
          "Revenge trading: mechanics and countermeasures",
          "Sizing down after losses without abandoning the process",
        ],
      },
    ],
    relatedSlugs: ["forex-foundations", "strategy-development-lab"],
    faqs: [
      {
        question: "Why is a risk course recommended before strategy courses?",
        answer:
          "Because sizing and survival mistakes, not bad entries, end most trading careers. Risk first is the academy's founding principle.",
      },
      {
        question: "Does the course tell me how much money to trade with?",
        answer:
          "No — and nobody honest can. It teaches the math and limits that keep any starting capital as safe as possible while you learn.",
      },
    ],
  },
  {
    slug: "strategy-development-lab",
    title: "Strategy Development Lab",
    description:
      "Turn ideas into written, testable strategies: rule definition, historical replay, sample discipline, metric interpretation and iterative improvement.",
    difficulty: "Advanced",
    category: "Strategy Development",
    access: "premium",
    plannedDurationHours: 8,
    plannedLessonCount: 20,
    outcomes: [
      "Write strategies as unambiguous if/then rule sets",
      "Test ideas on historical data with honest sample sizes",
      "Read win rate, expectancy and drawdown metrics without self-deception",
      "Iterate rules based on evidence instead of feelings",
      "Document a strategy so another person could execute it",
    ],
    prerequisites: ["Risk Management Essentials", "One analysis course (Price Action, SMC or ICT)"],
    modules: [
      {
        title: "From idea to rule set",
        lessons: [
          "Entry, exit, risk and invalidation as explicit rules",
          "Choosing instruments and sessions deliberately",
          "The strategy specification document",
        ],
      },
      {
        title: "Testing without lying to yourself",
        lessons: [
          "Replay testing workflow and honest sample sizes",
          "Out-of-sample checks and curve-fitting traps",
          "Metrics: expectancy, drawdown, streaks",
        ],
      },
      {
        title: "Improvement loops",
        lessons: [
          "Changing one variable at a time",
          "When to retire a strategy",
          "From tested rules to practice-account execution",
        ],
      },
    ],
    relatedSlugs: ["smart-money-concepts", "risk-management-essentials"],
    faqs: [
      {
        question: "Will I finish with a profitable strategy?",
        answer:
          "You will finish with a rigorous process for building and testing strategies. Anyone promising a finished profitable strategy is selling hindsight.",
      },
      {
        question: "Does the lab include automated backtesting software?",
        answer:
          "The course teaches manual historical replay workflows first; the Market Lab tool automates them when it ships. Automation comes with the tool, not before the skill.",
      },
    ],
  },
];

/** Homepage learning paths — grounded in the course catalog above. */
export interface LearningPath {
  slug: string;
  title: string;
  description: string;
  difficulty: CourseDifficulty;
  /** Count of catalog courses mapped to this path (real, from COURSES). */
  courseCount: number;
}

export const LEARNING_PATHS: readonly LearningPath[] = [
  {
    slug: "forex-foundations-path",
    title: "Forex Foundations",
    description:
      "From zero to reading the market: quotes, sessions, charts and the vocabulary every other course builds on.",
    difficulty: "Beginner",
    courseCount: COURSES.filter(
      (course) => course.category === "Foundations" || course.slug === "forex-foundations",
    ).length,
  },
  {
    slug: "price-action-mastery-path",
    title: "Price Action Mastery",
    description:
      "Structure, levels and candle context — a complete path to reading raw price without indicators.",
    difficulty: "Intermediate",
    courseCount: COURSES.filter((course) => course.category === "Price Action").length,
  },
  {
    slug: "smart-money-concepts-path",
    title: "Smart Money Concepts",
    description:
      "Liquidity, order blocks and dealing ranges — taught as testable rules, not storytelling.",
    difficulty: "Advanced",
    courseCount: COURSES.filter((course) => course.category === "Smart Money Concepts").length,
  },
  {
    slug: "ict-concepts-path",
    title: "ICT Concepts",
    description:
      "Power of three, killzones and PD arrays — the model studied carefully, with historical drills.",
    difficulty: "Advanced",
    courseCount: COURSES.filter((course) => course.category === "ICT").length,
  },
  {
    slug: "risk-management-path",
    title: "Risk Management",
    description:
      "Sizing, stops, drawdown control and losing well — the path every student takes first.",
    difficulty: "Beginner",
    courseCount: COURSES.filter((course) => course.category === "Risk Management").length,
  },
  {
    slug: "strategy-development-path",
    title: "Strategy Development",
    description:
      "From idea to written, tested, documented strategy — the discipline that separates study from gambling.",
    difficulty: "Advanced",
    courseCount: COURSES.filter((course) => course.category === "Strategy Development").length,
  },
];

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested; used by catalog filters and detail pages)
// ---------------------------------------------------------------------------

export function getCourseBySlug(slug: string): Course | undefined {
  return COURSES.find((course) => course.slug === slug);
}

export function getRelatedCourses(course: Course): Course[] {
  return course.relatedSlugs
    .map((slug) => getCourseBySlug(slug))
    .filter((related): related is Course => Boolean(related));
}

export interface CourseFilterState {
  query: string;
  category: CourseCategory | "all";
  difficulty: CourseDifficulty | "all";
  access: CourseAccess | "all";
  sort: "recommended" | "title" | "duration-asc" | "duration-desc";
}

export const DEFAULT_COURSE_FILTERS: CourseFilterState = {
  query: "",
  category: "all",
  difficulty: "all",
  access: "all",
  sort: "recommended",
};

/** Pure catalog filter + sort — shared by the client UI and unit tests. */
export function filterCourses(courses: readonly Course[], filters: CourseFilterState): Course[] {
  const query = filters.query.trim().toLowerCase();

  const filtered = courses.filter((course) => {
    if (filters.category !== "all" && course.category !== filters.category) return false;
    if (filters.difficulty !== "all" && course.difficulty !== filters.difficulty) return false;
    if (filters.access !== "all" && course.access !== filters.access) return false;
    if (query) {
      const haystack = `${course.title} ${course.description} ${course.category}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  switch (filters.sort) {
    case "title":
      sorted.sort((a, b) => a.title.localeCompare(b.title));
      break;
    case "duration-asc":
      sorted.sort((a, b) => a.plannedDurationHours - b.plannedDurationHours);
      break;
    case "duration-desc":
      sorted.sort((a, b) => b.plannedDurationHours - a.plannedDurationHours);
      break;
    case "recommended":
      // Curated order: foundational first, then by difficulty.
      sorted.sort((a, b) => {
        const order: Record<CourseDifficulty, number> = {
          Beginner: 0,
          Intermediate: 1,
          Advanced: 2,
        };
        return order[a.difficulty] - order[b.difficulty];
      });
      break;
  }
  return sorted;
}
