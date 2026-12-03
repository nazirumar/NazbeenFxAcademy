/**
 * Forex topic library seed (Phase 09) — the structured curriculum from the
 * Phase 09 design. SMC/ICT/CRT descriptions are written as widely-taught
 * discretionary interpretations, NOT universally accepted financial facts;
 * every entry says so where relevant. Seeded idempotently by the admin
 * workspace (and at startup by ensureTopicsSeeded).
 */

export type TopicCategory =
  | "FOREX_FOUNDATIONS"
  | "TECHNICAL_ANALYSIS"
  | "SMART_MONEY_CONCEPTS"
  | "ICT_CONCEPTS"
  | "CRT"
  | "RISK_MANAGEMENT"
  | "TRADING_PSYCHOLOGY";

export type TopicLevel = "BEGINNER" | "INTERMEDIATE" | "ADVANCED";

export interface TopicSeed {
  slug: string;
  title: string;
  category: TopicCategory;
  description: string;
  difficulty: TopicLevel;
  objectives: string[];
  relatedTopicSlugs: string[];
}

export const TOPIC_SEEDS: TopicSeed[] = [
  // --- Forex Foundations -----------------------------------------------------
  {
    slug: "what-is-forex",
    title: "What is Forex?",
    category: "FOREX_FOUNDATIONS",
    description: "The foreign-exchange market: what is traded, who participates, market hours and why it is the largest financial market.",
    difficulty: "BEGINNER",
    objectives: ["Define the foreign exchange market", "Name the main participant groups", "Describe the 24/5 session structure"],
    relatedTopicSlugs: ["currency-pairs", "sessions-and-timeframes"],
  },
  {
    slug: "currency-pairs",
    title: "Currency pairs",
    category: "FOREX_FOUNDATIONS",
    description: "How currencies are quoted in pairs, majors/minors/exotics, and what the quoted price means.",
    difficulty: "BEGINNER",
    objectives: ["Read a currency pair quote", "Distinguish majors, minors and exotics", "Explain bid and ask"],
    relatedTopicSlugs: ["base-and-quote", "pips", "spread"],
  },
  {
    slug: "base-and-quote",
    title: "Base and quote currencies",
    category: "FOREX_FOUNDATIONS",
    description: "The first currency in a pair is the base; the second is the quote. Direction of the trade follows from this order.",
    difficulty: "BEGINNER",
    objectives: ["Identify base and quote currency", "Relate long/short direction to the base currency"],
    relatedTopicSlugs: ["currency-pairs", "pips"],
  },
  {
    slug: "pips",
    title: "Pips",
    category: "FOREX_FOUNDATIONS",
    description: "The standard unit of price movement, how pip value depends on pair and lot size.",
    difficulty: "BEGINNER",
    objectives: ["Define a pip", "Compute pip value for standard lots on a major pair"],
    relatedTopicSlugs: ["lots", "position-sizing"],
  },
  {
    slug: "lots",
    title: "Lots",
    category: "FOREX_FOUNDATIONS",
    description: "Standard (100k), mini (10k) and micro (1k) lot sizes and how they scale exposure.",
    difficulty: "BEGINNER",
    objectives: ["Convert lot size to position size", "Relate lot size to pip value"],
    relatedTopicSlugs: ["pips", "position-sizing", "leverage"],
  },
  {
    slug: "spread",
    title: "Spreads",
    category: "FOREX_FOUNDATIONS",
    description: "The gap between bid and ask: what causes it, typical widths, and its cost impact per trade.",
    difficulty: "BEGINNER",
    objectives: ["Define bid-ask spread", "Estimate spread cost for a trade", "Explain why spreads widen around news"],
    relatedTopicSlugs: ["currency-pairs", "trading-costs"],
  },
  {
    slug: "leverage",
    title: "Leverage",
    category: "FOREX_FOUNDATIONS",
    description: "Trading notional exposure larger than capital. Amplifies both gains and losses; high leverage is the fastest route to account ruin — this topic teaches the mechanics and the risks.",
    difficulty: "BEGINNER",
    objectives: ["Explain notional vs margin", "Compute margin used for a position", "Describe how leverage accelerates drawdown"],
    relatedTopicSlugs: ["margin", "position-sizing", "drawdown"],
  },
  {
    slug: "margin",
    title: "Margin",
    category: "FOREX_FOUNDATIONS",
    description: "Collateral held against open positions; margin level, used margin, free margin and stop-outs.",
    difficulty: "BEGINNER",
    objectives: ["Define margin and margin level", "Explain margin calls and stop-outs"],
    relatedTopicSlugs: ["leverage", "drawdown"],
  },

  // --- Technical Analysis ----------------------------------------------------
  {
    slug: "trends",
    title: "Trends",
    category: "TECHNICAL_ANALYSIS",
    description: "Higher highs/lows vs lower highs/lows; trend, range and transition — the descriptive backbone of chart reading.",
    difficulty: "BEGINNER",
    objectives: ["Classify trend direction from swing structure", "Describe range conditions"],
    relatedTopicSlugs: ["market-structure", "support-and-resistance"],
  },
  {
    slug: "support-and-resistance",
    title: "Support and resistance",
    category: "TECHNICAL_ANALYSIS",
    description: "Price zones where reactions have repeatedly occurred; role reversal and confluence.",
    difficulty: "BEGINNER",
    objectives: ["Mark horizontal zones objectively", "Explain role reversal after a break"],
    relatedTopicSlugs: ["trends", "market-structure"],
  },
  {
    slug: "candlestick-structure",
    title: "Candlestick structure",
    category: "TECHNICAL_ANALYSIS",
    description: "Open, high, low, close; bodies and wicks as a record of the session's auction.",
    difficulty: "BEGINNER",
    objectives: ["Read OHLC from a candle", "Interpret body/wick relationships descriptively"],
    relatedTopicSlugs: ["trends", "candle-ranges"],
  },
  {
    slug: "market-structure",
    title: "Market structure",
    category: "TECHNICAL_ANALYSIS",
    description: "Swing highs/lows, structure breaks and phases. In SMC terminology structure breaks are labelled BOS/MSS/CHOCH — taught here as chart-reading interpretation.",
    difficulty: "INTERMEDIATE",
    objectives: ["Define swing highs/lows", "Describe what a structure break is and how it is labelled", "Compare trend vs range behaviour"],
    relatedTopicSlugs: ["bos", "mss", "choch", "multiple-timeframes"],
  },
  {
    slug: "multiple-timeframes",
    title: "Multiple timeframes",
    category: "TECHNICAL_ANALYSIS",
    description: "Top-down analysis: context on higher timeframes, execution on lower ones, and the narrative traps of mixing them.",
    difficulty: "INTERMEDIATE",
    objectives: ["Run a three-timeframe top-down read", "Keep context and execution timeframes distinct"],
    relatedTopicSlugs: ["market-structure", "sessions-and-timeframes"],
  },

  // --- Smart Money Concepts ----------------------------------------------------
  {
    slug: "liquidity",
    title: "Liquidity",
    category: "SMART_MONEY_CONCEPTS",
    description: "In SMC teaching: areas of resting orders (stops beyond extremes, equal highs/lows) that price is interpreted as seeking. A discretionary framework concept.",
    difficulty: "INTERMEDIATE",
    objectives: ["Describe what SMC calls liquidity pools", "Mark equal highs/lows as taught", "Explain this is an interpretive lens, not an order-book fact"],
    relatedTopicSlugs: ["liquidity-sweep", "premium-and-discount"],
  },
  {
    slug: "liquidity-sweep",
    title: "Liquidity sweep",
    category: "SMART_MONEY_CONCEPTS",
    description: "SMC interpretation: a move beyond a prior extreme that 'takes liquidity' before reversing. Taught as a pattern to recognise, not a guarantee.",
    difficulty: "INTERMEDIATE",
    objectives: ["Recognise the taught sweep pattern", "Distinguish sweep vs genuine breakout in hindsight examples", "Apply risk framing to failed sweeps"],
    relatedTopicSlugs: ["liquidity", "bos", "fvg"],
  },
  {
    slug: "bos",
    title: "BOS (Break of Structure)",
    category: "SMART_MONEY_CONCEPTS",
    description: "SMC label for price closing beyond a prior swing in the trend direction — read as trend continuation.",
    difficulty: "INTERMEDIATE",
    objectives: ["Define BOS as taught", "Mark a BOS on an example chart description", "Connect BOS to trend continuation logic"],
    relatedTopicSlugs: ["mss", "market-structure", "displacement"],
  },
  {
    slug: "mss",
    title: "MSS (Market Structure Shift)",
    category: "SMART_MONEY_CONCEPTS",
    description: "SMC label for the first structure break against the prevailing move, often following a sweep — read as a possible reversal signal.",
    difficulty: "INTERMEDIATE",
    objectives: ["Define MSS as taught", "Distinguish MSS from BOS", "Describe confirmation expectations and failure cases"],
    relatedTopicSlugs: ["bos", "choch", "liquidity-sweep", "fvg"],
  },
  {
    slug: "choch",
    title: "CHOCH (Change of Character)",
    category: "SMART_MONEY_CONCEPTS",
    description: "Closely related to MSS: the swing-level break that suggests the character of the trend changed. Naming varies between SMC teachers — this topic reconciles the vocabulary. Taught as an interpretive chart-reading label, not a mechanical fact.",
    difficulty: "INTERMEDIATE",
    objectives: ["Explain CHOCH vs MSS naming", "Mark a CHOCH in a described example"],
    relatedTopicSlugs: ["mss", "bos"],
  },
  {
    slug: "fvg",
    title: "Fair Value Gaps (FVG)",
    category: "SMART_MONEY_CONCEPTS",
    description: "SMC teaching: a three-candle imbalance where price moved so fast that a 'gap' between wicks is left; price is interpreted as often revisiting it.",
    difficulty: "INTERMEDIATE",
    objectives: ["Identify the three-candle FVG pattern as taught", "Distinguish bullish and bearish FVG", "Treat fill behaviour as probabilistic interpretation"],
    relatedTopicSlugs: ["displacement", "order-block", "mss"],
  },
  {
    slug: "order-block",
    title: "Order Blocks",
    category: "SMART_MONEY_CONCEPTS",
    description: "SMC teaching: the last opposing candle before a displacement move, interpreted as institutional interest. Zones are marked and retested in the framework.",
    difficulty: "INTERMEDIATE",
    objectives: ["Mark an order block per the taught rules", "Explain refinement with FVG/structure", "Frame failures and invalidation"],
    relatedTopicSlugs: ["breaker-block", "fvg", "displacement"],
  },
  {
    slug: "breaker-block",
    title: "Breaker Blocks",
    category: "SMART_MONEY_CONCEPTS",
    description: "SMC teaching: an order block that failed and was broken through, then re-read as the opposite kind of zone. Contrast with plain order blocks.",
    difficulty: "ADVANCED",
    objectives: ["Define the breaker transformation as taught", "Contrast breaker vs order block behaviour", "Recognise it is a discretionary interpretation"],
    relatedTopicSlugs: ["order-block", "mss"],
  },
  {
    slug: "premium-and-discount",
    title: "Premium and Discount",
    category: "SMART_MONEY_CONCEPTS",
    description: "SMC teaching: within a dealing range, the upper half is 'premium' and the lower half 'discount'; longs are preferred at discount, shorts at premium — an interpretation, not a law.",
    difficulty: "ADVANCED",
    objectives: ["Split a range into premium/discount", "Apply the preference rule as taught", "State the interpretive nature explicitly"],
    relatedTopicSlugs: ["dealing-ranges", "liquidity"],
  },
  {
    slug: "displacement",
    title: "Displacement",
    category: "SMART_MONEY_CONCEPTS",
    description: "SMC teaching: energetic, large-bodied moves that 'leave imbalances' (FVGs) and signal conviction in the framework.",
    difficulty: "INTERMEDIATE",
    objectives: ["Describe displacement characteristics", "Relate displacement to FVG creation"],
    relatedTopicSlugs: ["fvg", "bos", "order-block"],
  },

  // --- ICT Concepts -----------------------------------------------------------
  {
    slug: "ict-2022-concepts",
    title: "ICT 2022 mentorship concepts",
    category: "ICT_CONCEPTS",
    description: "The 2022 ICT mentorship model as taught: sweep of a short-term high/low, displacement, MSS, entry on the FVG — with explicit framing that it is a discretionary model taught by one educator.",
    difficulty: "ADVANCED",
    objectives: ["Outline the 2022 model sequence as taught", "Identify each component on described examples", "Explain model failure modes and risk framing"],
    relatedTopicSlugs: ["liquidity-sweep", "mss", "fvg", "entry-confirmations"],
  },
  {
    slug: "dealing-ranges",
    title: "Dealing ranges",
    category: "ICT_CONCEPTS",
    description: "ICT teaching: the high-to-low range that defines premium/discount and where the next interest lies.",
    difficulty: "ADVANCED",
    objectives: ["Define a dealing range as taught", "Relate it to premium/discount zones"],
    relatedTopicSlugs: ["premium-and-discount", "liquidity"],
  },
  {
    slug: "session-models",
    title: "Session-based models",
    category: "ICT_CONCEPTS",
    description: "ICT teaching: Asia/London/New York session behaviours (e.g. London open sweeps, NY reversals) as time-based patterns — descriptive, not predictive guarantees.",
    difficulty: "ADVANCED",
    objectives: ["Name the session windows", "Describe the taught per-session tendencies", "Emphasise these are tendencies, not rules"],
    relatedTopicSlugs: ["sessions-and-timeframes", "liquidity-sweep"],
  },
  {
    slug: "entry-confirmations",
    title: "Entry confirmations",
    category: "ICT_CONCEPTS",
    description: "How SMC/ICT teaching sequences confirmation: context → sweep → displacement → MSS → FVG entry. Educational description of the logic, not trade advice.",
    difficulty: "ADVANCED",
    objectives: ["Reproduce the confirmation sequence as taught", "Explain why each step exists in the framework", "Note that confirmation ≠ certainty"],
    relatedTopicSlugs: ["mss", "fvg", "liquidity-sweep"],
  },

  // --- CRT --------------------------------------------------------------------
  {
    slug: "candle-ranges",
    title: "Candle ranges (CRT)",
    category: "CRT",
    description: "Candle Range Theory teaching: a reference candle defines a range; subsequent candles are read as expansion/raids of that range. A discretionary framework from CRT educators.",
    difficulty: "ADVANCED",
    objectives: ["Define the reference candle range", "Describe expansion vs raid as taught", "Frame it as interpretation"],
    relatedTopicSlugs: ["range-expansion", "candlestick-structure"],
  },
  {
    slug: "range-expansion",
    title: "Range expansion (CRT)",
    category: "CRT",
    description: "CRT teaching: how price leaving the reference range is interpreted as expansion and continuation vs a raid that returns.",
    difficulty: "ADVANCED",
    objectives: ["Describe expansion criteria as taught", "Contrast expansion with failed raids"],
    relatedTopicSlugs: ["candle-ranges", "displacement"],
  },
  {
    slug: "crt-liquidity",
    title: "CRT liquidity concepts",
    category: "CRT",
    description: "How CRT maps SMC liquidity ideas onto candle-range highs/lows; the raid-and-reverse pattern taught by CRT educators.",
    difficulty: "ADVANCED",
    objectives: ["Map candle-range extremes to liquidity", "Describe the raid-reversal sequence as taught"],
    relatedTopicSlugs: ["candle-ranges", "liquidity-sweep"],
  },
  {
    slug: "crt-confirmation",
    title: "CRT confirmation rules",
    category: "CRT",
    description: "The confirmation conditions CRT teaching uses after a raid (rejection, expansion back inside the range) — described educationally.",
    difficulty: "ADVANCED",
    objectives: ["List taught confirmation conditions", "Explain failure handling"],
    relatedTopicSlugs: ["candle-ranges", "range-expansion"],
  },

  // --- Risk Management ----------------------------------------------------------
  {
    slug: "position-sizing",
    title: "Position sizing",
    category: "RISK_MANAGEMENT",
    description: "Turning a risk percentage into a lot size using stop distance and pip value — arithmetic every student must master.",
    difficulty: "BEGINNER",
    objectives: ["Compute lot size from risk %, stop distance and pip value", "Explain why sizing comes before entries"],
    relatedTopicSlugs: ["pips", "lots", "risk-percentage"],
  },
  {
    slug: "risk-percentage",
    title: "Risk percentage",
    category: "RISK_MANAGEMENT",
    description: "Common teaching suggests 0.5–2% per trade; the right number depends on drawdown tolerance, not profit hopes.",
    difficulty: "BEGINNER",
    objectives: ["Explain the 1% convention and its rationale", "Relate risk % to consecutive-loss survival"],
    relatedTopicSlugs: ["position-sizing", "drawdown"],
  },
  {
    slug: "risk-reward",
    title: "Risk/reward",
    category: "RISK_MANAGEMENT",
    description: "Comparing potential loss to potential gain; why the ratio interacts with win rate rather than replacing it.",
    difficulty: "BEGINNER",
    objectives: ["Compute R:R for a described trade", "Explain the R:R vs win-rate trade-off"],
    relatedTopicSlugs: ["position-sizing", "expectancy-basics"],
  },
  {
    slug: "drawdown",
    title: "Drawdown",
    category: "RISK_MANAGEMENT",
    description: "Peak-to-trough decline of equity: how it compounds, why deep drawdowns need outsized gains to recover, and how to monitor it.",
    difficulty: "INTERMEDIATE",
    objectives: ["Compute a drawdown percentage", "Explain the recovery asymmetry", "Describe drawdown monitoring habits"],
    relatedTopicSlugs: ["risk-percentage", "leverage"],
  },
  {
    slug: "trading-costs",
    title: "Trading costs",
    category: "RISK_MANAGEMENT",
    description: "Spreads, commissions and swaps as a per-trade drag that scales with frequency and lot size.",
    difficulty: "INTERMEDIATE",
    objectives: ["Estimate total cost of a described trade", "Explain how frequency multiplies costs"],
    relatedTopicSlugs: ["spread", "overtrading"],
  },
  {
    slug: "risk-limits",
    title: "Risk limits",
    category: "RISK_MANAGEMENT",
    description: "Personal rules: daily loss limits, max trades per day, weekly stop — written, measurable and enforced on yourself.",
    difficulty: "INTERMEDIATE",
    objectives: ["Draft personal limit rules", "Explain how limits cap tail damage"],
    relatedTopicSlugs: ["risk-percentage", "drawdown", "trading-plans"],
  },

  // --- Trading Psychology --------------------------------------------------------
  {
    slug: "discipline",
    title: "Discipline",
    category: "TRADING_PSYCHOLOGY",
    description: "Following your own written rules; building checklists and review habits instead of relying on willpower.",
    difficulty: "BEGINNER",
    objectives: ["Write a personal checklist", "Explain rule-based vs impulse decisions"],
    relatedTopicSlugs: ["trading-plans", "patience"],
  },
  {
    slug: "patience",
    title: "Patience",
    category: "TRADING_PSYCHOLOGY",
    description: "Waiting for conditions instead of forcing trades; boredom as a documented overtrading trigger.",
    difficulty: "BEGINNER",
    objectives: ["Recognise forced-trade patterns", "Practice waiting with a documented plan"],
    relatedTopicSlugs: ["discipline", "overtrading"],
  },
  {
    slug: "emotional-decisions",
    title: "Emotional decisions",
    category: "TRADING_PSYCHOLOGY",
    description: "How fear, greed and frustration show up in recorded behaviour — and why journaling (not diagnosis) is the response.",
    difficulty: "BEGINNER",
    objectives: ["Name common emotional patterns", "Use journal tags to track them"],
    relatedTopicSlugs: ["discipline", "overtrading", "trading-plans"],
  },
  {
    slug: "overtrading",
    title: "Overtrading",
    category: "TRADING_PSYCHOLOGY",
    description: "Exceeding your planned frequency — often after losses or boredom; costs and drawdown compound with it.",
    difficulty: "BEGINNER",
    objectives: ["Define personal overtrading thresholds", "Connect overtrading to cost drag"],
    relatedTopicSlugs: ["trading-costs", "emotional-decisions", "risk-limits"],
  },
  {
    slug: "trading-plans",
    title: "Trading plans",
    category: "TRADING_PSYCHOLOGY",
    description: "The written plan: markets, setups, risk rules, review cadence. A plan is a learning tool — not a profit guarantee.",
    difficulty: "INTERMEDIATE",
    objectives: ["Draft a minimal trading plan", "Define review cadence and metrics tracked"],
    relatedTopicSlugs: ["discipline", "risk-limits", "what-is-a-trading-journal"],
  },

  // Supporting topics referenced above ----------------------------------------
  {
    slug: "sessions-and-timeframes",
    title: "Sessions and timeframes",
    category: "FOREX_FOUNDATIONS",
    description: "Sydney/Tokyo/London/New York windows, overlaps and how timeframe choice shapes noise and holding periods.",
    difficulty: "BEGINNER",
    objectives: ["Name the session windows and overlaps", "Pick timeframes consistent with intended holding periods"],
    relatedTopicSlugs: ["what-is-forex", "multiple-timeframes"],
  },
  {
    slug: "expectancy-basics",
    title: "Expectancy basics",
    category: "RISK_MANAGEMENT",
    description: "The average expected value per trade from win rate and average win/loss — a descriptive learning metric computed from recorded results, never a promise.",
    difficulty: "ADVANCED",
    objectives: ["Compute expectancy from win rate, avg win, avg loss", "Explain small-sample instability"],
    relatedTopicSlugs: ["risk-reward", "drawdown"],
  },
  {
    slug: "what-is-a-trading-journal",
    title: "What is a trading journal?",
    category: "TRADING_PSYCHOLOGY",
    description: "Recording trades, reasoning, emotions and reviews so patterns become visible; the foundation this academy's Phase 07 tooling builds on.",
    difficulty: "BEGINNER",
    objectives: ["List journal fields that matter", "Describe the weekly review habit"],
    relatedTopicSlugs: ["trading-plans", "discipline"],
  },
];

export const TOPIC_CATEGORIES: { key: TopicCategory; label: string; blurb: string }[] = [
  { key: "FOREX_FOUNDATIONS", label: "Forex Foundations", blurb: "What the market is and how it is quoted." },
  { key: "TECHNICAL_ANALYSIS", label: "Technical Analysis", blurb: "Reading charts descriptively." },
  { key: "SMART_MONEY_CONCEPTS", label: "Smart Money Concepts", blurb: "The SMC interpretive framework." },
  { key: "ICT_CONCEPTS", label: "ICT Concepts", blurb: "The ICT mentorship model family." },
  { key: "CRT", label: "CRT", blurb: "Candle Range Theory as taught by its educators." },
  { key: "RISK_MANAGEMENT", label: "Risk Management", blurb: "Sizing, costs and survival arithmetic." },
  { key: "TRADING_PSYCHOLOGY", label: "Trading Psychology", blurb: "Behaviour, habits and review." },
];
