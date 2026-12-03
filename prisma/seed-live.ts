import { PrismaClient } from "@prisma/client";

/**
 * Phase 11 — idempotent seed of live-learning categories and meeting
 * providers. Run: npx tsx prisma/seed-live.ts
 * Creates ONLY missing rows (matched by slug); never creates sessions,
 * registrations or statistics. Safe to run repeatedly.
 */

const CATEGORIES = [
  { slug: "market-basics", name: "Market Basics", sortOrder: 10 },
  { slug: "technical-analysis", name: "Technical Analysis", sortOrder: 20 },
  { slug: "smart-money", name: "Smart Money Concepts", sortOrder: 30 },
  { slug: "risk-management", name: "Risk Management", sortOrder: 40 },
  { slug: "trading-psychology", name: "Trading Psychology", sortOrder: 50 },
  { slug: "strategy-review", name: "Strategy Review", sortOrder: 60 },
  { slug: "journal-clinic", name: "Journal Clinic", sortOrder: 70 },
  { slug: "community-events", name: "Community Events", sortOrder: 80 },
] as const;

const PROVIDERS = [
  { slug: "external-link", name: "External meeting link (approved providers)", kind: "EXTERNAL_LINK" as const, allowedDomains: ["zoom.us", "meet.google.com", "teams.microsoft.com", "meet.jit.si", "jitsi.member.fsf.org"] },
  { slug: "zoom", name: "Zoom", kind: "EXTERNAL_LINK" as const, allowedDomains: ["zoom.us", "*.zoom.us"] },
  { slug: "google-meet", name: "Google Meet", kind: "EXTERNAL_LINK" as const, allowedDomains: ["meet.google.com"] },
  { slug: "jitsi", name: "Jitsi Meet (embeddable)", kind: "EMBEDDED" as const, allowedDomains: ["meet.jit.si"] },
  { slug: "api-integration", name: "Provider API (not configured)", kind: "API" as const, allowedDomains: [], enabled: false },
] as const;

const db = new PrismaClient();

void (async () => {
  const admin = await db.user.findFirst({ where: { role: { in: ["ADMIN", "SUPER_ADMIN"] } }, select: { id: true } });
  let createdCategories = 0;
  for (const category of CATEGORIES) {
    const existing = await db.liveSessionCategory.findUnique({ where: { slug: category.slug }, select: { id: true } });
    if (existing) continue;
    await db.liveSessionCategory.create({ data: { ...category }, select: { id: true } });
    createdCategories += 1;
  }
  let createdProviders = 0;
  for (const provider of PROVIDERS) {
    const existing = await db.liveSessionProvider.findUnique({ where: { slug: provider.slug }, select: { id: true } });
    if (existing) continue;
    await db.liveSessionProvider.create({
      data: {
        slug: provider.slug,
        name: provider.name,
        kind: provider.kind,
        allowedDomains: [...provider.allowedDomains],
        enabled: provider.slug !== "api-integration",
      },
      select: { id: true },
    });
    createdProviders += 1;
  }
  console.log(`[seed-live] categories: ${CATEGORIES.length} defined, ${createdCategories} created; providers: ${PROVIDERS.length} defined, ${createdProviders} created (idempotent)`);
  await db.$disconnect();
})();
