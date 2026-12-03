import { PrismaClient } from "@prisma/client";

/**
 * Phase 10 — idempotent seed of the initial community spaces.
 *
 * Run: npx tsx prisma/seed-community.ts
 * - Creates ONLY spaces that do not exist yet (matched by slug).
 * - Never creates discussions, users, profiles, counts or testimonials.
 * - Safe to run repeatedly; never deletes or reorders existing spaces.
 */

const SPACES = [
  { slug: "forex-beginners", name: "Forex Beginners", description: "First steps: pairs, pips, lots, spreads and how the market works. No question is too basic.", sortOrder: 10 },
  { slug: "forex-fundamentals", name: "Forex Fundamentals", description: "Macroeconomics, central banks, interest rates and news events — the fundamentals behind price movement.", sortOrder: 20 },
  { slug: "technical-analysis", name: "Technical Analysis", description: "Trends, support and resistance, candlestick structure and multi-timeframe reading.", sortOrder: 30 },
  { slug: "smart-money-concepts", name: "Smart Money Concepts", description: "SMC study group: liquidity, market structure, order blocks, FVGs and premium/discount. Concepts are interpretations to test, not guarantees.", sortOrder: 40 },
  { slug: "ict-concepts", name: "ICT Concepts", description: "ICT-style models: dealing ranges, session-based frameworks and entry confirmations as taught in the academy.", sortOrder: 50 },
  { slug: "crt", name: "CRT", description: "Candle Range Theory study: candle ranges, range expansion and confirmation rules.", sortOrder: 60 },
  { slug: "risk-management", name: "Risk Management", description: "Position sizing, risk percentage, drawdown control and trading costs — the part that keeps you in the game.", sortOrder: 70 },
  { slug: "trading-psychology", name: "Trading Psychology", description: "Discipline, patience, emotional decisions and process over outcome.", sortOrder: 80 },
  { slug: "strategy-development", name: "Strategy Development", description: "Turning ideas into written rules and testing them — process discussion, never signals.", sortOrder: 90 },
  { slug: "trading-journals", name: "Trading Journals", description: "Journaling practice: reviewing your own data, spotting mistakes and tracking discipline.", sortOrder: 100 },
  { slug: "academy-announcements", name: "Academy Announcements", description: "Official academy news and course updates. Staff-posted; everyone can read.", sortOrder: 110, posting: "STAFF_ONLY" },
  { slug: "course-discussions", name: "Course Discussions", description: "Course- and lesson-specific questions. Enrollment is enforced — only enrolled students see course threads.", sortOrder: 120 },
] as const;

const db = new PrismaClient();

void (async () => {
  const admin = await db.user.findFirst({ where: { role: { in: ["ADMIN", "SUPER_ADMIN"] } }, select: { id: true } });
  let created = 0;
  for (const space of SPACES) {
    const existing = await db.communitySpace.findUnique({ where: { slug: space.slug }, select: { id: true } });
    if (existing) continue;
    await db.communitySpace.create({
      data: {
        slug: space.slug,
        name: space.name,
        description: space.description,
        kind: "GENERAL",
        posting: "posting" in space && space.posting === "STAFF_ONLY" ? "STAFF_ONLY" : "OPEN",
        sortOrder: space.sortOrder,
        createdById: admin?.id ?? null,
      },
      select: { id: true },
    });
    created += 1;
  }
  console.log(`[seed-community] spaces: ${SPACES.length} defined, ${created} created (idempotent — existing spaces untouched)`);
  await db.$disconnect();
})();
