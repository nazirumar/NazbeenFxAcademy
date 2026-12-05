/**
 * Free resource library — typed content (Phase 02).
 *
 * These are original educational articles written for Nazbeen Academy.
 * They are published directly from configuration (no database needed for
 * static content) and contain no financial promises — only education.
 */

export const RESOURCE_CATEGORIES = [
  "Forex Basics",
  "Price Action",
  "Market Structure",
  "Liquidity",
  "Smart Money Concepts",
  "ICT",
  "Risk Management",
  "Psychology",
  "Strategy Development",
] as const;

export type ResourceCategory = (typeof RESOURCE_CATEGORIES)[number];

export type ResourceBlock =
  | { type: "paragraph"; text: string }
  | { type: "heading"; text: string }
  | { type: "list"; items: readonly string[]; ordered?: boolean }
  | { type: "callout"; text: string };

export interface ResourceArticle {
  slug: string;
  title: string;
  category: ResourceCategory;
  description: string;
  readingMinutes: number;
  /** ISO date the article was written/last reviewed for this site. */
  updatedAt: string;
  blocks: readonly ResourceBlock[];
  relatedSlugs: readonly string[];
}

export const RESOURCES: readonly ResourceArticle[] = [
  {
    slug: "understanding-currency-pairs",
    title: "Understanding Currency Pairs",
    category: "Forex Basics",
    description:
      "Majors, minors and exotics: how currency pairs are constructed, what the quote actually tells you, and which pairs behave differently.",
    readingMinutes: 5,
    updatedAt: "2026-12-01",
    relatedSlugs: ["what-is-a-pip", "market-structure-explained"],
    blocks: [
      {
        type: "paragraph",
        text: "Every Forex trade is an exchange of one currency for another, which is why prices are always quoted in pairs. The first currency is the base, the second is the quote. When EUR/USD is quoted at 1.0850, one euro costs 1.0850 US dollars. If the number rises, the euro strengthened against the dollar; if it falls, the dollar strengthened against the euro.",
      },
      { type: "heading", text: "Majors, minors and exotics" },
      {
        type: "paragraph",
        text: "The major pairs all contain the US dollar — EUR/USD, GBP/USD, USD/JPY, USD/CHF, AUD/USD, USD/CAD and NZD/USD. They carry the deepest liquidity and the tightest spreads, which is why most beginners should study them before touching anything else.",
      },
      {
        type: "list",
        items: [
          "Majors: USD paired with the other reserve currencies — deepest liquidity, tightest spreads",
          "Minors (crosses): major currencies without the dollar, such as EUR/GBP or AUD/JPY",
          "Exotics: a major against an emerging-market currency — wider spreads, thinner liquidity, sharper moves",
        ],
      },
      { type: "heading", text: "What the quote tells you" },
      {
        type: "paragraph",
        text: "A quote shows two prices: the bid (what buyers will pay) and the ask (what sellers want). The gap between them is the spread — your immediate transaction cost. Liquidity, session timing and volatility all move the spread, which is why the same pair trades differently in the London session than late in the New York afternoon.",
      },
      {
        type: "callout",
        text: "Education note: none of this is a recommendation to trade any specific pair. It is the vocabulary you need before risk and strategy study can make sense.",
      },
    ],
  },
  {
    slug: "what-is-a-pip",
    title: "What Is a Pip?",
    category: "Forex Basics",
    description:
      "The smallest conventional price increment in Forex, how to calculate its value, and why pip math is the foundation of position sizing.",
    readingMinutes: 4,
    updatedAt: "2026-12-01",
    relatedSlugs: ["position-sizing-works", "understanding-currency-pairs"],
    blocks: [
      {
        type: "paragraph",
        text: "A pip (percentage in point) is the conventional fourth decimal place in most currency pairs. If EUR/USD moves from 1.0850 to 1.0851, it moved one pip. For pairs quoted with two decimals, like USD/JPY, the pip is the second decimal place (150.24 → 150.25). Modern platforms also show a fifth (or third) decimal — the pipette — which is one tenth of a pip.",
      },
      { type: "heading", text: "Why pips matter" },
      {
        type: "paragraph",
        text: "Pips only matter because of what they convert into: your account currency. Pip value depends on the pair, the position size and the quote currency. For a standard lot (100,000 units) of EUR/USD, one pip is conventionally $10; for a mini lot it is $1; for a micro lot it is $0.10. A 20-pip stop on a mini lot is therefore roughly a $20 risk — before spread and slippage.",
      },
      {
        type: "list",
        ordered: true,
        items: [
          "Identify the pair and whether USD is the quote currency",
          "Convert the pip size to the position size you are actually trading",
          "Multiply by your stop distance in pips to get real monetary risk",
          "Check that number against your risk-per-trade rule before entering",
        ],
      },
      {
        type: "callout",
        text: "If you cannot state your exact monetary risk before entering a trade, you are not ready to place it. Pip math is the bridge between 'points on a chart' and 'money in an account'.",
      },
    ],
  },
  {
    slug: "position-sizing-works",
    title: "How Position Sizing Works",
    category: "Risk Management",
    description:
      "The formula that turns a stop distance and a risk percentage into a position size — the single most protective habit in trading.",
    readingMinutes: 6,
    updatedAt: "2026-12-01",
    relatedSlugs: ["risk-management-importance", "what-is-a-pip"],
    blocks: [
      {
        type: "paragraph",
        text: "Position sizing answers one question: given where my invalidation point is, how large can my position be so that being wrong costs exactly the amount I chose to risk? Traders who ask this question before every entry survive their learning curve far longer than traders who guess size first and hope later.",
      },
      { type: "heading", text: "The formula" },
      {
        type: "paragraph",
        text: "Position size = (account × risk percentage) ÷ (stop distance in pips × pip value). Example: a $5,000 account risking 1% ($50), with a 25-pip stop and a $1-per-pip mini lot, gives $50 ÷ $25 = 2 mini lots. The same setup with a 50-pip stop halves the size. Wider stop, smaller position — always.",
      },
      {
        type: "list",
        items: [
          "Fix your risk percentage first — commonly 0.5% to 1% while learning",
          "Define the stop from market structure, not from the size you want",
          "Compute size from those two numbers; never reverse-engineer the stop",
          "Recalculate for every trade — stop distance changes, size changes with it",
        ],
      },
      { type: "heading", text: "What sizing protects" },
      {
        type: "paragraph",
        text: "Consistent sizing keeps every decision equally survivable. Ten losses in a row at 1% risk is a ~9.6% drawdown — uncomfortable but recoverable. The same streak at 10% risk is a ~65% drawdown, which needs a near-doubling of the account just to break even. Sizing is not a detail; it is the difference between a bad week and the end of your trading.",
      },
      {
        type: "callout",
        text: "The academy's tools will include a position-size calculator, but learn the manual math first: a trader who needs a calculator to be safe does not yet understand risk.",
      },
    ],
  },
  {
    slug: "market-structure-explained",
    title: "Understanding Market Structure",
    category: "Market Structure",
    description:
      "Swings, highs and lows: how to define trend and range objectively, and why structure is the backbone of every analysis method.",
    readingMinutes: 6,
    updatedAt: "2026-12-01",
    relatedSlugs: ["liquidity-explained", "what-is-a-pip"],
    blocks: [
      {
        type: "paragraph",
        text: "Market structure is the pattern of swings a chart leaves behind: higher highs and higher lows in an uptrend, lower highs and lower lows in a downtrend, and overlapping swings in a range. Its power is objectivity — structure either fits the definition or it does not, which makes it checkable where 'it feels bullish' never is.",
      },
      { type: "heading", text: "Defining swings with rules" },
      {
        type: "paragraph",
        text: "A practical starting definition: a swing high is a candle peak with at least two lower highs on each side; a swing low mirrors it. The exact candle count matters less than applying the same rule consistently — otherwise you will unconsciously see the structure you want to see.",
      },
      {
        type: "list",
        items: [
          "Uptrend: price makes higher highs and higher lows without breaking the prior swing low",
          "Downtrend: lower highs and lower lows without breaking the prior swing high",
          "Range: swings overlap; edges of the range become the levels that matter",
          "Transition: a break of the opposing swing warns that the current state may be ending",
        ],
      },
      { type: "heading", text: "Timeframes and honesty" },
      {
        type: "paragraph",
        text: "Structure looks different on every timeframe, which is why top-down analysis starts higher and works lower. It also means 'the trend' is meaningless without a timeframe attached. Mark your structure before looking for setups, accept that transitions are gradual, and let the market invalidate your read instead of your hope.",
      },
      {
        type: "callout",
        text: "Structure reading is a skill drilled in the academy's Market Lab once it ships — replay hides the future so your markup can be checked against what actually happened.",
      },
    ],
  },
  {
    slug: "liquidity-explained",
    title: "Liquidity Explained",
    category: "Liquidity",
    description:
      "Where orders rest, why price is drawn to them, and how liquidity concepts — sweeps, pools and inducement — frame market movement.",
    readingMinutes: 7,
    updatedAt: "2026-12-01",
    relatedSlugs: ["market-structure-explained", "fair-value-gap-explained"],
    blocks: [
      {
        type: "paragraph",
        text: "Liquidity is the supply of orders around price. Stop losses cluster beyond obvious levels; entry orders cluster at them; breakout orders wait above and below. Because large players need counterparties to fill size, price often travels to where those orders sit — which is why moves that 'look random' often connect areas where liquidity pooled.",
      },
      { type: "heading", text: "The liquidity map" },
      {
        type: "list",
        items: [
          "Buy-side liquidity: orders above highs — equal highs and trend highs are the obvious pools",
          "Sell-side liquidity: orders below lows — the mirror image",
          "Sweep: a push through a pool that fails to hold, often reversing sharply once orders are filled",
          "Inducement: visible, tempting liquidity placed to pull traders in early",
        ],
      },
      {
        type: "paragraph",
        text: "None of this requires believing in a conspiracy. It follows from mechanics: stop orders must execute somewhere, large orders must be worked over time, and visible levels coordinate behavior. Treating liquidity as a description of order flow — rather than a magic explanation — keeps the concept useful.",
      },
      { type: "heading", text: "Practical use without overreach" },
      {
        type: "paragraph",
        text: "A liquidity lens improves questions, not predictions: 'which side of the chart holds the stops that would fuel the next move?' is checkable on replay. What it does not give you is certainty — sweeps fail, continuation happens, and the same pattern carries different meaning in different contexts.",
      },
      {
        type: "callout",
        text: "Liquidity concepts are expanded — and historically tested — in the academy's Smart Money Concepts and ICT courses. Nothing here is a trade recommendation.",
      },
    ],
  },
  {
    slug: "fair-value-gap-explained",
    title: "What Is a Fair Value Gap?",
    category: "Smart Money Concepts",
    description:
      "The three-candle imbalance structure, why it forms, how traders frame it, and what the honest limitations of the concept are.",
    readingMinutes: 5,
    updatedAt: "2026-12-01",
    relatedSlugs: ["liquidity-explained", "market-structure-explained"],
    blocks: [
      {
        type: "paragraph",
        text: "A fair value gap (FVG) is a three-candle structure where the wick of the first candle and the wick of the third candle do not overlap — leaving a gap between them that price crossed so quickly that, in theory, two-sided trading barely occurred there. In SMC vocabulary it marks an imbalance: a stretch of one-sided order flow.",
      },
      { type: "heading", text: "How traders frame it" },
      {
        type: "paragraph",
        text: "Two framings dominate. The first treats the gap as an inefficiency the market may revisit and 'rebalance' — a return to the gap is watched for reactions. The second treats a filled gap as information about strength: a gap that never fills during a trend is a footprint of persistent one-sided flow. Both are hypotheses about behavior, not laws.",
      },
      {
        type: "list",
        items: [
          "Bullish FVG: gap appears during an upward move — watched as potential support on retest",
          "Bearish FVG: the mirror image during a downward move",
          "Mitigation: price returning to the gap, where resting interest may react",
          "Context decides meaning: the same gap behaves differently in trend, range and after news",
        ],
      },
      {
        type: "callout",
        text: "An FVG is an observation, not a signal. The academy teaches it alongside historical testing so the concept earns (or loses) your trust through evidence.",
      },
    ],
  },
  {
    slug: "risk-management-importance",
    title: "The Importance of Risk Management",
    category: "Risk Management",
    description:
      "Why position sizing and loss limits decide trading survival more than any entry method — with the drawdown math that makes it visceral.",
    readingMinutes: 5,
    updatedAt: "2026-12-01",
    relatedSlugs: ["position-sizing-works", "building-a-trading-journal"],
    blocks: [
      {
        type: "paragraph",
        text: "Ask a struggling trader what they need and you will hear 'better entries'. Ask a professional and you will hear 'risk control'. The difference is experience: entries decide whether a trade wins; risk management decides whether you are still trading next year.",
      },
      { type: "heading", text: "The drawdown math nobody feels until it happens" },
      {
        type: "list",
        items: [
          "A 10% drawdown needs an 11% gain to recover",
          "A 25% drawdown needs a 33% gain",
          "A 50% drawdown needs a 100% gain",
          "A 75% drawdown needs a 300% gain",
        ],
      },
      {
        type: "paragraph",
        text: "Losses compound asymmetrically. Risking 1% per trade, a ten-loss streak costs about 9.6% — painful but ordinary. Risking 10% per trade, the same streak costs about 65% and, statistically, most traders abandon the strategy — or the account — long before recovery.",
      },
      { type: "heading", text: "The four habits that matter" },
      {
        type: "list",
        ordered: true,
        items: [
          "A fixed maximum risk per trade, chosen in a calm moment and never renegotiated mid-loss",
          "Position size computed from stop distance — never from conviction",
          "Daily and total loss limits that force you to stop while decisions are still good",
          "A journal that records whether you followed your own rules, separately from the outcome",
        ],
      },
      {
        type: "callout",
        text: "Trading foreign exchange carries a high risk of loss. Risk management reduces — never removes — that risk, and education is not financial advice.",
      },
    ],
  },
  {
    slug: "building-a-trading-journal",
    title: "Building a Trading Journal",
    category: "Strategy Development",
    description:
      "What to record for every practice trade, how to review without bias, and why the journal — not memory — is where improvement actually happens.",
    readingMinutes: 6,
    updatedAt: "2026-12-01",
    relatedSlugs: ["risk-management-importance", "position-sizing-works"],
    blocks: [
      {
        type: "paragraph",
        text: "Memory is a terrible analyst. It keeps the wins vivid, edits the losses, and remembers the strategy you meant to follow rather than the one you traded. A journal fixes that: it is the only honest record of what you actually did, which makes it the only reliable input for improvement.",
      },
      { type: "heading", text: "What every entry should capture" },
      {
        type: "list",
        items: [
          "Setup: the strategy and the conditions that qualified the trade",
          "Decision: entry, stop, target and position size — with the reason for each",
          "Emotion: the honest state you traded in (calm, rushed, tilted, bored)",
          "Outcome: the result in R-multiples, not just currency",
          "Compliance: did you follow every rule? (yes/no — a separate judgment from profit)",
        ],
      },
      { type: "heading", text: "How to review without lying to yourself" },
      {
        type: "paragraph",
        text: "Review in fixed cycles — weekly for patterns, monthly for statistics. Sort by compliance first: rule-following losses are the cost of doing business; rule-breaking wins are the most dangerous trades in your journal because they reward the wrong behavior. Only after the compliance lens do you examine whether the rules themselves need adjusting — a strategy decision, made deliberately and one change at a time.",
      },
      {
        type: "callout",
        text: "The academy's trading journal — structured trades, statistics, CSV import/export and AI-assisted review — is available in your dashboard. A disciplined process still matters more than any tool used carelessly.",
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function getResourceBySlug(slug: string): ResourceArticle | undefined {
  return RESOURCES.find((article) => article.slug === slug);
}

export function getRelatedResources(article: ResourceArticle): ResourceArticle[] {
  return article.relatedSlugs
    .map((slug) => getResourceBySlug(slug))
    .filter((related): related is ResourceArticle => Boolean(related));
}

export interface ResourceFilterState {
  query: string;
  category: ResourceCategory | "all";
}

export const DEFAULT_RESOURCE_FILTERS: ResourceFilterState = {
  query: "",
  category: "all",
};

/** Pure filter used by the resources page (client-side, unit-tested). */
export function filterResources(
  articles: readonly ResourceArticle[],
  filters: ResourceFilterState,
): ResourceArticle[] {
  const query = filters.query.trim().toLowerCase();
  return articles.filter((article) => {
    if (filters.category !== "all" && article.category !== filters.category) return false;
    if (query) {
      const haystack = `${article.title} ${article.description} ${article.category}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}
