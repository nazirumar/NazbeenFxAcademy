/**
 * Membership plan seed — IDEMPOTENT.
 *
 * FREE is free (0 kobo). PRO is a MONTHLY NGN plan and PRO ANNUAL the same
 * product billed yearly; both carry concrete default prices so Paystack
 * checkout can actually run. The admin team can change or clear the amounts in
 * Admin → Memberships without a redeploy. Feature keys map 1:1 to the
 * entitlement catalog; unimplemented features never activate access.
 */
import { config as loadEnv } from "dotenv";
import { PrismaClient } from "@prisma/client";

// Match Next's precedence (.env.local over .env) so Paystack plan sync works
// when the keys only live in .env.local.
loadEnv({ path: ".env.local" });
loadEnv();

const prisma = new PrismaClient();

/** Default Pro price: NGN 15,000 per month (minor units = kobo). */
const PRO_PRICE_MINOR = 1_500_000;
/** Annual Pro: NGN 150,000 — two months cheaper than 12 × monthly. */
const PRO_YEARLY_PRICE_MINOR = 15_000_000;

const PRO_FEATURES = [
  "COURSE_FREE_ACCESS",
  "COURSE_PREMIUM_ACCESS",
  "LEARNING_PATH_ADVANCED",
  "JOURNAL_ANALYTICS",
  "AI_TUTOR_ACCESS",
];

const PLANS = [
  {
    slug: "free",
    name: "Free",
    description:
      "Start learning the market with the free curriculum and core tools. No card, no clock.",
    currency: "NGN",
    amountMinor: 0,
    interval: "ONE_TIME" as const,
    features: ["COURSE_FREE_ACCESS"],
    displayOrder: 1,
  },
  {
    slug: "pro",
    name: "Pro",
    description:
      "The full curriculum: premium courses, advanced learning paths, the trading journal and every implemented Pro feature, billed monthly.",
    currency: "NGN",
    amountMinor: PRO_PRICE_MINOR,
    interval: "MONTHLY" as const,
    features: PRO_FEATURES,
    displayOrder: 2,
  },
  {
    slug: "pro-yearly",
    name: "Pro Annual",
    description:
      "Everything in Pro, paid once a year. Two months cheaper than paying monthly for twelve months.",
    currency: "NGN",
    amountMinor: PRO_YEARLY_PRICE_MINOR,
    interval: "YEARLY" as const,
    features: PRO_FEATURES,
    displayOrder: 3,
  },
];

/** Paystack plan intervals (documented values). */
const PROVIDER_INTERVAL: Record<string, string> = {
  MONTHLY: "monthly",
  QUARTERLY: "quarterly",
  YEARLY: "annually",
};

/**
 * Best-effort provider sync: recurring plans need a Paystack Plan code for
 * auto-renewal. Skips silently when no key is configured, when the plan is a
 * one-time charge, or when a code already exists — so the seed stays
 * idempotent and never fails because the provider is unreachable.
 */
async function ensureProviderPlan(
  slug: string,
  interval: string,
  amountMinor: number,
  currency: string,
): Promise<void> {
  const providerInterval = PROVIDER_INTERVAL[interval];
  if (!providerInterval || amountMinor <= 0) return;

  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) {
    console.log(`[seed-plans] PAYSTACK_SECRET_KEY not set — provider sync skipped for ${slug}`);
    return;
  }

  const existing = await prisma.membershipPlan.findUnique({
    where: { slug },
    select: { id: true, name: true, providerPlanCode: true },
  });
  if (!existing || existing.providerPlanCode) return;

  try {
    const response = await fetch("https://api.paystack.co/plan", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: `${existing.name} (${providerInterval})`,
        amount: amountMinor,
        interval: providerInterval,
        currency,
      }),
    });
    const payload = (await response.json().catch(() => null)) as {
      status?: boolean;
      message?: string;
      data?: { plan_code?: string };
    } | null;
    const code = payload?.data?.plan_code;
    if (!response.ok || !payload?.status || !code) {
      console.log(
        `[seed-plans] provider sync failed for ${slug}: ${payload?.message ?? response.status}`,
      );
      return;
    }
    await prisma.membershipPlan.update({
      where: { slug },
      data: { providerPlanCode: code },
    });
    console.log(`[seed-plans] provider plan synced for ${slug}: ${code}`);
  } catch (error) {
    console.log(
      `[seed-plans] provider sync error for ${slug}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

async function main(): Promise<void> {
  for (const plan of PLANS) {
    await prisma.membershipPlan.upsert({
      where: { slug: plan.slug },
      update: {
        name: plan.name,
        description: plan.description,
        currency: plan.currency,
        amountMinor: plan.amountMinor,
        interval: plan.interval,
        features: plan.features,
        displayOrder: plan.displayOrder,
        status: "ACTIVE",
        isPublic: true,
      },
      create: {
        slug: plan.slug,
        name: plan.name,
        description: plan.description,
        currency: plan.currency,
        amountMinor: plan.amountMinor,
        interval: plan.interval,
        features: plan.features,
        status: "ACTIVE",
        displayOrder: plan.displayOrder,
        isPublic: true,
      },
    });
    await ensureProviderPlan(plan.slug, plan.interval, plan.amountMinor, plan.currency);
  }
  console.log(
    `[seed-plans] done — ${PLANS.length} plans (Pro ${PRO_PRICE_MINOR / 100} NGN/month, Pro Annual ${PRO_YEARLY_PRICE_MINOR / 100} NGN/year)`,
  );
}

main()
  .catch((error) => {
    console.error("[seed-plans] failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
