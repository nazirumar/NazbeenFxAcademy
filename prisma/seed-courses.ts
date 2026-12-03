/**
 * Course-engine seed — IDEMPOTENT, run on top of the base seed.
 *
 * - Creates the twelve managed categories.
 * - Imports the six planned catalog courses as metadata (IN_REVIEW, not
 *   public) except Forex Foundations, which ships as a PUBLISHED demo
 *   curriculum labelled `isSample` — the UI shows a development-content
 *   banner wherever it appears.
 * - Adds one sample assessment per selected lesson with real answer keys.
 * - Creates the seven learning paths over real courses.
 * - Creates NO instructors (assignments are made by admins) and NO admins.
 *
 * Run: npx tsx prisma/seed-courses.ts
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const CATEGORIES = [
  ["Forex Foundations", "Currency basics, quotes, pips and market mechanics."],
  ["Fundamental Analysis", "Macro drivers, central banks and economic data."],
  ["Technical Analysis", "Charts, indicators and technical confluence."],
  ["Price Action", "Candles, levels and market-structure reading."],
  ["Market Structure", "Trends, ranges and structural framing."],
  ["Smart Money Concepts", "Liquidity and institutional-footprint study."],
  ["ICT Concepts", "The Inner Circle Trader model, studied critically."],
  ["Risk Management", "Position sizing, exposure and drawdown control."],
  ["Trading Psychology", "Discipline, process and decision hygiene."],
  ["Strategy Development", "Rules, testing and honest evaluation."],
  ["Trading Platforms", "Charts, order types and tooling."],
  ["Trading Journal", "Structured review and process metrics."],
] as const;

interface LessonSeed {
  slug: string;
  title: string;
  contentHtml: string;
  durationMinutes?: number;
  isPreview?: boolean;
  quiz?: {
    title: string;
    instructions: string;
    passingScore: number;
    showCorrectAnswers: boolean;
    questions: QuestionSeed[];
  };
}

interface QuestionSeed {
  type: "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER" | "NUMERICAL";
  prompt: string;
  points?: number;
  explanation?: string;
  options?: { text: string; isCorrect: boolean }[];
  numericAnswer?: number;
  numericTolerance?: number;
  gradingNotes?: string;
}

function article(html: string): string {
  return html.trim();
}

// ---------------------------------------------------------------------------
// Forex Foundations — demo curriculum (labelled isSample)
// ---------------------------------------------------------------------------

const FOREX_FOUNDATIONS_MODULES: { title: string; description: string; lessons: LessonSeed[] }[] = [
  {
    title: "Introduction to Forex",
    description: "What the market is, who trades it, and what this course will and will not promise.",
    lessons: [
      {
        slug: "what-is-forex",
        title: "What is the foreign exchange market?",
        isPreview: true,
        durationMinutes: 8,
        contentHtml: article(`
<h2>The largest market nobody visits</h2>
<p>Forex — foreign exchange — is the market where one currency is exchanged for another. A Japanese car importer buying euros needs yen-to-euro conversion; a hedge fund may trade the same pair to express a macro view. The market itself is a global network of banks, brokers, funds, companies and individuals.</p>
<h2>What you should expect from education</h2>
<p>Forex trading carries a high risk of loss. Most retail accounts that trade actively lose money. Learning here means building understanding — terminology, mechanics, risk — not promises of income.</p>
<h3>Key terms</h3>
<ul>
<li><strong>Pair</strong> — the two currencies being exchanged, e.g. EUR/USD.</li>
<li><strong>Base / quote</strong> — the first currency is the base, the second the quote.</li>
<li><strong>Spread</strong> — the difference between the buy (ask) and sell (bid) price.</li>
</ul>
<p>This course is educational. Nothing here is financial advice.</p>`),
      },
      {
        slug: "who-trades-forex",
        title: "Who trades forex — and why",
        durationMinutes: 7,
        contentHtml: article(`
<h2>Participants</h2>
<p>Central banks manage monetary policy and reserves. Commercial banks quote prices and facilitate flows. Companies exchange currency for real business. Funds trade macro views. Retail traders participate through brokers.</p>
<h2>Why this matters for you</h2>
<p>Understanding <em>who</em> moves the market helps you judge liquidity and volatility. Retail traders are price takers: execution, costs and risk management matter more than predictions.</p>`),
      },
    ],
  },
  {
    title: "Currency Pairs",
    description: "Majors, minors and exotics — how pairs are quoted and grouped.",
    lessons: [
      {
        slug: "major-minor-exotic-pairs",
        title: "Majors, minors and exotics",
        durationMinutes: 8,
        contentHtml: article(`
<h2>Pair groups</h2>
<p><strong>Majors</strong> pair the US dollar with the largest economies (EUR/USD, GBP/USD, USD/JPY, USD/CHF, AUD/USD, USD/CAD, NZD/USD). They are the most liquid and typically carry the lowest spreads.</p>
<p><strong>Minors (crosses)</strong> exchange two major currencies without the dollar (EUR/GBP, EUR/JPY). <strong>Exotics</strong> pair a major with an emerging-market currency (USD/TRY, USD/ZAR) — wider spreads and sharper moves.</p>
<h2>Practical takeaway</h2>
<p>Beginners usually study one or two majors deeply rather than scanning twenty pairs. Liquidity and predictable session behaviour make learning easier.</p>`),
      },
      {
        slug: "reading-a-quote",
        title: "Reading a quote: base, quote, bid and ask",
        durationMinutes: 9,
        contentHtml: article(`
<h2>Anatomy of EUR/USD = 1.0850</h2>
<p>The pair reads "one euro buys 1.0850 US dollars". If you buy EUR/USD you buy euros and sell dollars; if you sell, the reverse.</p>
<p>Brokers quote two prices: <strong>bid</strong> (what they buy at — your sell price) and <strong>ask</strong> (what they sell at — your buy price). The gap is the spread — your immediate cost.</p>
<h2>Direction</h2>
<p>You are always trading the <em>base</em> against the <em>quote</em>. Long EUR/USD profits when the euro strengthens against the dollar. There is no "bull market" in forex — only relative strength.</p>`),
      },
    ],
  },
  {
    title: "Pips and Pipettes",
    description: "The standard unit of price movement and how it converts to money.",
    lessons: [
      {
        slug: "what-is-a-pip",
        title: "What is a pip?",
        isPreview: true,
        durationMinutes: 7,
        contentHtml: article(`
<h2>Definition</h2>
<p>A pip is the standard unit of price movement. For most pairs quoted to four decimals (like EUR/USD 1.0850), one pip = 0.0001. For JPY pairs quoted to two decimals (USD/JPY 149.50), one pip = 0.01.</p>
<h2>Pipettes</h2>
<p>Many brokers show a fifth decimal (or third for JPY pairs) — a <em>pipette</em>, one tenth of a pip.</p>
<h2>Why pips matter</h2>
<p>Stop distances, targets and costs are described in pips. Before position sizing, you must translate pips into money at your lot size — the next lessons cover exactly that.</p>`),
        quiz: {
          title: "Pips knowledge check",
          instructions: "Answer all questions. Passing score 75%. One attempt in this demo.",
          passingScore: 75,
          showCorrectAnswers: true,
          questions: [
            {
              type: "SINGLE_CHOICE",
              prompt: "For EUR/USD quoted at 1.0850, one pip equals:",
              points: 1,
              explanation: "Four-decimal pairs move in 0.0001 steps — that is one pip.",
              options: [
                { text: "0.0001", isCorrect: true },
                { text: "0.001", isCorrect: false },
                { text: "0.01", isCorrect: false },
                { text: "1.0", isCorrect: false },
              ],
            },
            {
              type: "TRUE_FALSE",
              prompt: "For USD/JPY at 149.50, one pip equals 0.01.",
              points: 1,
              explanation: "JPY pairs are quoted to two decimals, so a pip is 0.01.",
              options: [
                { text: "True", isCorrect: true },
                { text: "False", isCorrect: false },
              ],
            },
            {
              type: "MULTIPLE_CHOICE",
              prompt: "Which of the following are majors (select all)?",
              points: 2,
              explanation: "Majors always include the US dollar plus a top economy.",
              options: [
                { text: "EUR/USD", isCorrect: true },
                { text: "EUR/GBP", isCorrect: false },
                { text: "USD/JPY", isCorrect: true },
                { text: "USD/TRY", isCorrect: false },
              ],
            },
            {
              type: "NUMERICAL",
              prompt: "EUR/USD moves from 1.0850 to 1.0883. How many pips is that? (Answer as a number.)",
              points: 2,
              explanation: "1.0883 − 1.0850 = 0.0033 = 33 pips.",
              numericAnswer: 33,
              numericTolerance: 0.5,
            },
          ],
        },
      },
      {
        slug: "pip-value-and-lot-size",
        title: "Pip value and lot size",
        durationMinutes: 10,
        contentHtml: article(`
<h2>From pips to money</h2>
<p>A standard lot is 100,000 units of the base currency. On EUR/USD, one pip on a standard lot is about $10; a mini lot (10,000) ≈ $1; a micro lot (1,000) ≈ $0.10. On pairs where the USD is not the quote currency, the value varies with the rate.</p>
<h2>Why beginners start small</h2>
<p>With micro lots you can experience real execution and real risk at single-digit dollar stakes. Position sizing (a later module) converts your risk-per-trade into lot size — never the other way around.</p>`),
      },
    ],
  },
  {
    title: "Spread and Trading Costs",
    description: "What execution really costs, including swaps.",
    lessons: [
      {
        slug: "spread-and-costs",
        title: "Spread, commissions and swap",
        durationMinutes: 9,
        contentHtml: article(`
<h2>Three costs</h2>
<p><strong>Spread</strong> — the bid/ask gap you pay at entry. <strong>Commission</strong> — some accounts charge per lot in exchange for tighter spreads. <strong>Swap</strong> — overnight financing applied when you hold a position past the daily rollover; it can be positive or negative.</p>
<h2>Strategy implication</h2>
<p>A 2-pip spread on a 5-pip target consumes 40% of the edge. Scalping is mostly a cost problem, which is why beginners study longer timeframes first.</p>`),
      },
      {
        slug: "slippage-and-execution",
        title: "Slippage and execution quality",
        durationMinutes: 7,
        contentHtml: article(`
<h2>What slippage is</h2>
<p>Your order fills at the next available price, which can differ from the screen price during fast markets or news releases. Slippage is normal; guarantees are not.</p>
<h2>Practical hygiene</h2>
<ul>
<li>Avoid trading through major news releases while learning.</li>
<li>Check that your stop orders are supported (server-side stops).</li>
<li>Journal execution quality, not just direction.</li>
</ul>`),
      },
    ],
  },
  {
    title: "Lots and Position Sizing",
    description: "Translating risk-per-trade into lot size — the skill that survives.",
    lessons: [
      {
        slug: "lot-sizes",
        title: "Standard, mini and micro lots",
        durationMinutes: 8,
        contentHtml: article(`
<h2>The lot ladder</h2>
<p>Standard = 100,000; mini = 10,000; micro = 1,000 units. Pip value scales linearly, so micro lots give fine-grained control over risk.</p>
<h2>Unit discipline</h2>
<p>Professionals think in risk units (percent of account), not in lots. Lot size is an OUTPUT of sizing, not an input.</p>`),
      },
      {
        slug: "position-sizing-formula",
        title: "The position sizing formula",
        durationMinutes: 12,
        contentHtml: article(`
<h2>Risk first</h2>
<p>Choose the maximum loss you accept per trade — commonly 0.5–1% for learners. Then:</p>
<pre><code>lot size = (account × risk %) / (stop distance in pips × pip value)</code></pre>
<p><strong>Example:</strong> $2,000 account, 1% risk ($20), 25-pip stop, $0.10 pip value (micro) → $20 / (25 × 0.10) = 8 micro lots.</p>
<h2>The rule that matters</h2>
<p>Stop distance is decided by the MARKET (structure, volatility); position size is then derived. Moving the stop to fit a bigger size is the classic beginner failure.</p>`),
        quiz: {
          title: "Position sizing check",
          instructions: "Show your reasoning in the written answer. Passing score 75%.",
          passingScore: 75,
          showCorrectAnswers: true,
          questions: [
            {
              type: "NUMERICAL",
              prompt: "Account $1,000, risk 1% ($10), stop 20 pips, pip value $0.10 (micro lot). How many micro lots? (Number)",
              points: 2,
              explanation: "$10 / (20 × $0.10) = 5 micro lots.",
              numericAnswer: 5,
              numericTolerance: 0.1,
            },
            {
              type: "TRUE_FALSE",
              prompt: "To fit a larger position you should widen your stop distance.",
              points: 1,
              explanation: "Stops come from market structure, not from desired size.",
              options: [
                { text: "True", isCorrect: false },
                { text: "False", isCorrect: true },
              ],
            },
            {
              type: "SHORT_ANSWER",
              prompt: "In two or three sentences: why does risking 5% per trade damage a learning account even if the strategy is break-even?",
              points: 2,
              explanation: "Graded by the instructor against the notes below.",
              gradingNotes:
                "Expected: 5% risk means a normal losing streak (e.g. 5 losses) halves the account; variance dominates; small risk keeps the sample size large enough to actually evaluate the strategy.",
            },
          ],
        },
      },
    ],
  },
  {
    title: "Leverage and Margin",
    description: "How leverage amplifies both outcomes — and how margin calls happen.",
    lessons: [
      {
        slug: "leverage-explained",
        title: "Leverage explained without myths",
        durationMinutes: 9,
        contentHtml: article(`
<h2>What leverage does</h2>
<p>Leverage lets you control a large notional with small margin. 1:100 leverage on $1,000 controls $100,000 notional — where a 1% adverse move ($1,000) equals your whole margin. Leverage multiplies outcomes in BOTH directions; it does not improve odds.</p>
<h2>The honest framing</h2>
<p>Your risk is set by stop distance and position size. Leverage only determines the required margin. High leverage with tiny stops is not "safe" — costs and slippage dominate.</p>`),
      },
      {
        slug: "margin-and-margin-calls",
        title: "Margin, margin level and margin calls",
        durationMinutes: 8,
        contentHtml: article(`
<h2>Mechanics</h2>
<p><strong>Used margin</strong> locks collateral for open positions. <strong>Margin level</strong> = equity / used margin × 100%. Brokers close positions automatically below a threshold (margin call / stop-out).</p>
<h2>Design your own floor</h2>
<p>Keep margin level far above broker minimums — e.g. never use more than 10–20% of equity as margin — so one bad day cannot force liquidation.</p>`),
      },
    ],
  },
  {
    title: "Market Sessions",
    description: "Sydney, Tokyo, London, New York — liquidity through the day.",
    lessons: [
      {
        slug: "trading-sessions",
        title: "The four sessions and the overlaps",
        durationMinutes: 8,
        contentHtml: article(`
<h2>Sessions (approximate, UTC)</h2>
<ul>
<li>Sydney 21:00–06:00 · Tokyo 00:00–09:00 · London 07:00–16:00 · New York 12:00–21:00</li>
</ul>
<p>The London–New York overlap (12:00–16:00 UTC) is typically the most liquid window for EUR/USD and GBP/USD; the Tokyo session drives JPY pairs.</p>
<h2>Application</h2>
<p>Match the pairs you study to their active sessions, and remember spreads widen around the daily rollover (21:00 UTC) and thin liquidity windows.</p>`),
      },
      {
        slug: "economic-calendar-basics",
        title: "The economic calendar: what beginners watch",
        durationMinutes: 8,
        contentHtml: article(`
<h2>High-impact releases</h2>
<p>Central-bank rate decisions, CPI inflation, employment reports (like US NFP) and GDP. Releases cause sharp repricing and wider spreads.</p>
<h2>Beginner protocol</h2>
<p>Know when high-impact events occur; either avoid open trades through them or explicitly accept the volatility. The calendar is context, not a signal by itself.</p>`),
      },
    ],
  },
  {
    title: "Risk Management Fundamentals",
    description: "The module that decides whether learning is survivable.",
    lessons: [
      {
        slug: "risk-per-trade",
        title: "Risk per trade and losing streaks",
        durationMinutes: 10,
        contentHtml: article(`
<h2>Survival math</h2>
<p>At 1% risk, ten straight losses cost ~9.6% of the account — recoverable. At 10% risk, the same streak costs ~65%. Streaks are NORMAL, not bad luck.</p>
<h2>Set your line</h2>
<p>Decide risk-per-trade (0.5–1% while learning) and a monthly drawdown limit (e.g. stop trading for the month at −10%). Write both down before the first demo trade.</p>`),
        quiz: {
          title: "Risk management fundamentals check",
          instructions: "Concepts and one written reflection. Passing score 75%.",
          passingScore: 75,
          showCorrectAnswers: true,
          questions: [
            {
              type: "SINGLE_CHOICE",
              prompt: "Ten consecutive 1%-risk losses reduce a $1,000 account to roughly:",
              points: 2,
              explanation: "0.99^10 ≈ 0.904 — about a 9.6% drawdown.",
              options: [
                { text: "≈ $904 (about −9.6%)", isCorrect: true },
                { text: "≈ $500", isCorrect: false },
                { text: "≈ $350", isCorrect: false },
                { text: "Exactly $900", isCorrect: false },
              ],
            },
            {
              type: "MULTIPLE_CHOICE",
              prompt: "Which belong in a written risk plan? (Select all)",
              points: 2,
              explanation: "A plan defines risk per trade, drawdown stops and review cadence.",
              options: [
                { text: "Maximum risk per trade", isCorrect: true },
                { text: "A monthly drawdown limit", isCorrect: true },
                { text: "A profit target that justifies oversized risk", isCorrect: false },
                { text: "Which session/pairs you trade", isCorrect: true },
              ],
            },
            {
              type: "TRUE_FALSE",
              prompt: "A trading plan may promise income targets as its primary goal.",
              points: 1,
              explanation: "Process goals belong in plans; income promises belong nowhere.",
              options: [
                { text: "True", isCorrect: false },
                { text: "False", isCorrect: true },
              ],
            },
          ],
        },
      },
      {
        slug: "stop-losses-and-structure",
        title: "Stop losses that respect structure",
        durationMinutes: 9,
        contentHtml: article(`
<h2>Where stops belong</h2>
<p>A stop marks where your idea is INVALID — beyond structure, noise buffer included. Placing stops by a fixed pip number without looking at the chart is backwards.</p>
<h2>Two rules</h2>
<ol>
<li>Define invalidation first, then size the position from it.</li>
<li>Never widen a stop on a losing position. If the idea is invalid, exit.</li>
</ol>`),
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Planned courses (metadata import from the typed catalog)
// ---------------------------------------------------------------------------

const PLANNED_COURSES = [
  { slug: "price-action-mastery", title: "Price Action Mastery", shortDescription: "Candles, levels and structure — reading the market without indicator clutter.", difficulty: "INTERMEDIATE" as const, category: "Price Action", access: "PREMIUM" as const, hours: 24 },
  { slug: "smart-money-concepts", title: "Smart Money Concepts", shortDescription: "Liquidity, institutional-footprint concepts and how to test them honestly.", difficulty: "ADVANCED" as const, category: "Smart Money Concepts", access: "PREMIUM" as const, hours: 22 },
  { slug: "ict-concepts", title: "ICT Concepts", shortDescription: "The ICT model studied critically — vocabulary, PD arrays and honest evaluation.", difficulty: "ADVANCED" as const, category: "ICT Concepts", access: "PREMIUM" as const, hours: 21 },
  { slug: "risk-management-essentials", title: "Risk Management Essentials", shortDescription: "Position sizing, exposure and drawdown control — the survival curriculum.", difficulty: "BEGINNER" as const, category: "Risk Management", access: "FREE" as const, hours: 12 },
  { slug: "trading-journal-discipline", title: "Trading Journal Discipline", shortDescription: "Structured review, process metrics and honest performance analysis.", difficulty: "INTERMEDIATE" as const, category: "Trading Journal", access: "FREE" as const, hours: 10 },
] as const;

const PATHS = [
  ["forex-beginner-path", "Forex Beginner Path", "From zero to a safe, sized, journalled start.", ["forex-foundations", "risk-management-essentials", "trading-journal-discipline"]],
  ["technical-analysis-path", "Technical Analysis Path", "Charts and confluence, one concept at a time.", ["forex-foundations", "price-action-mastery"]],
  ["price-action-path", "Price Action Path", "Read structure directly from candles and levels.", ["price-action-mastery"]],
  ["smc-learning-path", "SMC Learning Path", "Liquidity and footprint concepts — with testing discipline.", ["price-action-mastery", "smart-money-concepts"]],
  ["ict-concepts-path", "ICT Concepts Path", "The ICT model, studied critically and honestly.", ["smart-money-concepts", "ict-concepts"]],
  ["risk-management-path", "Risk Management Path", "Survival skills before strategy skills.", ["risk-management-essentials"]],
  ["strategy-development-path", "Strategy Development Path", "From idea to tested rule to reviewed journal.", ["trading-journal-discipline", "price-action-mastery"]],
] as const;

async function main(): Promise<void> {
  console.log("[seed-courses] starting…");

  // 1. Categories
  for (const [index, [name, description]] of CATEGORIES.entries()) {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    await prisma.courseCategory.upsert({
      where: { slug },
      update: { name, description },
      create: { name, slug, description, order: index + 1 },
    });
  }
  const categories = await prisma.courseCategory.findMany();
  const categoryBySlug = new Map(categories.map((c) => [c.slug, c]));
  console.log(`[seed-courses] categories: ${categories.length}`);

  const cat = (name: string) => {
    const found = categoryBySlug.get(name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""));
    if (!found) throw new Error(`Category missing: ${name}`);
    return found;
  };

  // 2. Forex Foundations — published demo curriculum
  const ff = await prisma.course.upsert({
    where: { slug: "forex-foundations" },
    update: {
      status: "PUBLISHED",
      isSample: true,
      title: "Forex Foundations",
      shortDescription:
        "Start safely: pairs, pips, costs, position sizing, leverage, sessions and risk — the mechanics every trader needs before any strategy.",
      fullDescription:
        "Forex Foundations builds the vocabulary and mechanics of the foreign exchange market: how pairs are quoted, what a pip is worth, what execution really costs, how position sizing converts risk into lot size, how leverage and margin actually behave, and how sessions and the economic calendar shape the trading day. The final module turns theory into a survivable risk plan.\n\nThis is the platform's development seed curriculum: it is complete enough to learn from, and every page labels it as demo content. Education only — nothing here is financial advice, and trading involves a high risk of loss.",
      objectives: [
        "Read any forex quote and explain base, quote, bid and ask",
        "Convert pips into money at any lot size",
        "Explain spread, commission, swap and slippage",
        "Size a position from a chosen risk percentage and stop distance",
        "Explain leverage, margin and margin calls without myths",
        "Match pairs to sessions and respect high-impact calendar events",
        "Write a personal risk plan with a drawdown limit",
      ],
      prerequisites: ["No prior trading experience required", "Willingness to practise on a demo account"],
      seoTitle: "Forex Foundations — beginner course | Nazbeen Academy",
      seoDescription: "Learn forex mechanics safely: pairs, pips, costs, sizing, leverage, sessions and risk. Demo curriculum from Nazbeen Academy — education only.",
      estimatedDurationHours: 6,
      difficulty: "BEGINNER",
      access: "FREE",
    },
    create: {
      slug: "forex-foundations",
      status: "PUBLISHED",
      isSample: true,
      title: "Forex Foundations",
      shortDescription:
        "Start safely: pairs, pips, costs, position sizing, leverage, sessions and risk — the mechanics every trader needs before any strategy.",
      fullDescription:
        "Forex Foundations builds the vocabulary and mechanics of the foreign exchange market: how pairs are quoted, what a pip is worth, what execution really costs, how position sizing converts risk into lot size, how leverage and margin actually behave, and how sessions and the economic calendar shape the trading day. The final module turns theory into a survivable risk plan.\n\nThis is the platform's development seed curriculum: it is complete enough to learn from, and every page labels it as demo content. Education only — nothing here is financial advice, and trading involves a high risk of loss.",
      objectives: [
        "Read any forex quote and explain base, quote, bid and ask",
        "Convert pips into money at any lot size",
        "Explain spread, commission, swap and slippage",
        "Size a position from a chosen risk percentage and stop distance",
        "Explain leverage, margin and margin calls without myths",
        "Match pairs to sessions and respect high-impact calendar events",
        "Write a personal risk plan with a drawdown limit",
      ],
      prerequisites: ["No prior trading experience required", "Willingness to practise on a demo account"],
      seoTitle: "Forex Foundations — beginner course | Nazbeen Academy",
      seoDescription: "Learn forex mechanics safely: pairs, pips, costs, sizing, leverage, sessions and risk. Demo curriculum from Nazbeen Academy — education only.",
      estimatedDurationHours: 6,
      difficulty: "BEGINNER",
      access: "FREE",
      categoryId: cat("Forex Foundations").id,
    },
    select: { id: true },
  });

  // Curriculum: idempotent per lesson slug; modules re-created only if empty.
  let moduleOrder = 0;
  for (const mod of FOREX_FOUNDATIONS_MODULES) {
    const existingModule = await prisma.courseModule.findFirst({
      where: { courseId: ff.id, title: mod.title },
      select: { id: true },
    });
    const moduleRow = existingModule
      ? await prisma.courseModule.update({
          where: { id: existingModule.id },
          data: { description: mod.description, status: "PUBLISHED" },
        })
      : await prisma.courseModule.create({
          data: { courseId: ff.id, title: mod.title, description: mod.description, order: moduleOrder, status: "PUBLISHED" },
        });
    moduleOrder += 1;

    let lessonOrder = 0;
    for (const lesson of mod.lessons) {
      // Article lessons host their assessments via quiz.lessonId — the
      // dedicated QUIZ lesson type is used for quiz-only lessons.
      const data = {
        title: lesson.title,
        type: ("ARTICLE" as const),
        contentHtml: lesson.contentHtml,
        durationMinutes: lesson.durationMinutes ?? 8,
        isPreview: lesson.isPreview ?? false,
        status: "PUBLISHED" as const,
      };
      const existingLesson = await prisma.lesson.findFirst({
        where: { courseId: ff.id, slug: lesson.slug },
        select: { id: true },
      });
      const lessonRow = existingLesson
        ? await prisma.lesson.update({ where: { id: existingLesson.id }, data })
        : await prisma.lesson.create({
            data: {
              ...data,
              courseId: ff.id,
              moduleId: moduleRow.id,
              slug: lesson.slug,
              order: lessonOrder,
            },
          });
      lessonOrder += 1;

      if (lesson.quiz) {
        const quizData = {
          title: lesson.quiz.title,
          instructions: lesson.quiz.instructions,
          passingScore: lesson.quiz.passingScore,
          showCorrectAnswers: lesson.quiz.showCorrectAnswers,
          published: true,
          attemptLimit: 1,
        };
        const existingQuiz = await prisma.quiz.findFirst({
          where: { lessonId: lessonRow.id },
          select: { id: true },
        });
        const quizRow = existingQuiz
          ? await prisma.quiz.update({ where: { id: existingQuiz.id }, data: quizData })
          : await prisma.quiz.create({
              data: { ...quizData, courseId: ff.id, lessonId: lessonRow.id },
            });

        let questionOrder = 0;
        for (const q of lesson.quiz.questions) {
          const existingQuestion = await prisma.quizQuestion.findFirst({
            where: { quizId: quizRow.id, prompt: q.prompt },
            select: { id: true, options: { select: { id: true } } },
          });
          if (existingQuestion) {
            await prisma.quizQuestion.update({
              where: { id: existingQuestion.id },
              data: {
                points: q.points ?? 1,
                explanation: q.explanation ?? null,
                numericAnswer: q.numericAnswer ?? null,
                numericTolerance: q.numericTolerance ?? null,
                gradingNotes: q.gradingNotes ?? null,
              },
            });
            if (q.options) {
              await prisma.quizOption.deleteMany({ where: { questionId: existingQuestion.id } });
              await prisma.quizOption.createMany({
                data: q.options.map((o, i) => ({ questionId: existingQuestion.id, text: o.text, isCorrect: o.isCorrect, order: i })),
              });
            }
            continue;
          }
          const question = await prisma.quizQuestion.create({
            data: {
              quizId: quizRow.id,
              type: q.type,
              prompt: q.prompt,
              points: q.points ?? 1,
              explanation: q.explanation ?? null,
              numericAnswer: q.numericAnswer ?? null,
              numericTolerance: q.numericTolerance ?? null,
              gradingNotes: q.gradingNotes ?? null,
              order: questionOrder,
            },
          });
          if (q.options) {
            await prisma.quizOption.createMany({
              data: q.options.map((o, i) => ({ questionId: question.id, text: o.text, isCorrect: o.isCorrect, order: i })),
            });
          }
          questionOrder += 1;
        }
        // The lesson itself is the quiz host — keep an article body alongside.
        if (lesson.contentHtml) {
          await prisma.lesson.update({ where: { id: lessonRow.id }, data: { contentHtml: lesson.contentHtml } });
        }
      }
    }
  }
  console.log("[seed-courses] Forex Foundations curriculum ready");

  // 3. Planned courses (IN_REVIEW — not public, no curriculum yet)
  for (const planned of PLANNED_COURSES) {
    await prisma.course.upsert({
      where: { slug: planned.slug },
      update: {
        title: planned.title,
        shortDescription: planned.shortDescription,
        difficulty: planned.difficulty,
        access: planned.access,
        categoryId: cat(planned.category).id,
        status: "IN_REVIEW",
      },
      create: {
        slug: planned.slug,
        title: planned.title,
        shortDescription: planned.shortDescription,
        fullDescription: `${planned.shortDescription}\n\nThis course is planned and in review. Its curriculum publishes with the ongoing course-engine rollout — the outline shown on the course page is the planned scope, not delivered lessons.`,
        difficulty: planned.difficulty,
        access: planned.access,
        status: "IN_REVIEW",
        estimatedDurationHours: planned.hours,
        categoryId: cat(planned.category).id,
      },
    });
  }
  console.log(`[seed-courses] planned courses: ${PLANNED_COURSES.length}`);

  // 4. Learning paths over real course rows
  let pathOrder = 0;
  for (const [slug, title, description, courseSlugs] of PATHS) {
    const path = await prisma.learningPath.upsert({
      where: { slug },
      update: { title, description },
      create: { slug, title, description, order: pathOrder },
    });
    pathOrder += 1;
    let entryOrder = 0;
    for (const courseSlug of courseSlugs) {
      const course = await prisma.course.findUnique({ where: { slug: courseSlug }, select: { id: true } });
      if (!course) continue;
      await prisma.learningPathCourse.upsert({
        where: { pathId_courseId: { pathId: path.id, courseId: course.id } },
        update: { order: entryOrder },
        create: { pathId: path.id, courseId: course.id, order: entryOrder, isRequired: true },
      });
      entryOrder += 1;
    }
  }
  console.log(`[seed-courses] learning paths: ${PATHS.length}`);

  const totals = await Promise.all([
    prisma.course.count(),
    prisma.courseModule.count(),
    prisma.lesson.count(),
    prisma.quiz.count(),
    prisma.quizQuestion.count(),
    prisma.learningPath.count(),
  ]);
  console.log(
    `[seed-courses] done — courses ${totals[0]}, modules ${totals[1]}, lessons ${totals[2]}, ` +
      `quizzes ${totals[3]}, questions ${totals[4]}, paths ${totals[5]}`,
  );
}

main()
  .catch((error) => {
    console.error("[seed-courses] failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
