/**
 * Membership plan seed — IDEMPOTENT.
 *
 * FREE is free (0 kobo). PRO ships WITHOUT a price (amountMinor = 0) — the
 * prompt forbids inventing Pro pricing, so /pricing shows "Price to be
 * announced" until an admin sets the real amount in Admin → Memberships.
 * Feature keys map 1:1 to the entitlement catalog; unimplemented features
 * never activate access.
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const PLANS = [
  {
    slug: "free",
    name: "Free",
    description: "Start learning the market with the free curriculum and core tools. No card, no clock.",
    amountMinor: 0,
    interval: "ONE_TIME" as const,
    features: ["COURSE_FREE_ACCESS"],
    displayOrder: 1,
  },
  {
    slug: "pro",
    name: "Pro",
    description:
      "The full curriculum: premium courses, advanced learning paths and every implemented Pro feature. Pricing is announced before checkout opens.",
    amountMinor: 0,
    interval: "MONTHLY" as const,
    features: [
      "COURSE_FREE_ACCESS",
      "COURSE_PREMIUM_ACCESS",
      "LEARNING_PATH_ADVANCED",
    ],
    displayOrder: 2,
  },
];

async function main(): Promise<void> {
  for (const plan of PLANS) {
    await prisma.membershipPlan.upsert({
      where: { slug: plan.slug },
      update: {
        name: plan.name,
        description: plan.description,
        features: plan.features,
        displayOrder: plan.displayOrder,
      },
      create: {
        slug: plan.slug,
        name: plan.name,
        description: plan.description,
        currency: "NGN",
        amountMinor: plan.amountMinor,
        interval: plan.interval,
        features: plan.features,
        status: "ACTIVE",
        displayOrder: plan.displayOrder,
        isPublic: true,
      },
    });
  }
  console.log(`[seed-plans] done — ${PLANS.length} plans (PRO price intentionally unset)`);
}

main()
  .catch((error) => {
    console.error("[seed-plans] failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
