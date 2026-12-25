import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { fail, ok, type ApiResult } from "@/types/api";
import { addPeriod } from "@/modules/billing/money";

/**
 * Entitlement engine — the ONLY writer of Entitlement rows. Verified payments
 * activate access; failures and pending states never do. Feature catalog
 * flags which entitlements correspond to implemented functionality.
 */

export const ENTITLEMENT_CATALOG = {
  COURSE_FREE_ACCESS: { label: "Free courses & public resources", implemented: true },
  COURSE_PREMIUM_ACCESS: { label: "Premium courses & advanced learning paths", implemented: true },
  LEARNING_PATH_ADVANCED: { label: "Advanced learning paths", implemented: true },
  JOURNAL_ANALYTICS: { label: "Advanced journal analytics", implemented: true },
  MARKET_LAB_ACCESS: { label: "Market Lab", implemented: true },
  MARKET_REPLAY_ACCESS: { label: "Market Replay", implemented: true },
  AI_TUTOR_ACCESS: { label: "AI tutor & journal assistant", implemented: true },
  LIVE_CLASSES_ACCESS: { label: "Live classes & webinars (paid membership)", implemented: true },
  STRATEGY_LAB_ACCESS: { label: "Strategy Lab", implemented: true },
} as const satisfies Record<string, { label: string; implemented: boolean }>;

export type EntitlementFeatureKey = keyof typeof ENTITLEMENT_CATALOG;

export interface EntitlementState {
  entitled: boolean;
  source: "SUBSCRIPTION" | "ENTITLEMENT" | "NONE";
  expiresAt: Date | null;
}

/**
 * Pure decision core (unit-tested): a user is entitled when an ACTIVE
 * subscription exists OR an active, unexpired entitlement row exists.
 */
export function decideEntitlement(
  subscription: { status: string; paidThrough: Date | null } | null,
  rows: { status: string; expiresAt: Date | null }[],
  now: Date = new Date(),
): EntitlementState {
  if (subscription && subscription.status === "ACTIVE") {
    return { entitled: true, source: "SUBSCRIPTION", expiresAt: subscription.paidThrough };
  }
  if (
    subscription &&
    ["CANCELLED", "PAST_DUE", "SUSPENDED"].includes(subscription.status) &&
    subscription.paidThrough &&
    subscription.paidThrough > now
  ) {
    // Paid-through policy: cancelled/past-due members keep access until the
    // end of the period they already paid for.
    return { entitled: true, source: "SUBSCRIPTION", expiresAt: subscription.paidThrough };
  }
  for (const row of rows) {
    if (row.status === "ACTIVE" && (row.expiresAt === null || row.expiresAt > now)) {
      return { entitled: true, source: "ENTITLEMENT", expiresAt: row.expiresAt };
    }
  }
  return { entitled: false, source: "NONE", expiresAt: null };
}

function planGrantsFeature(plan: { features: unknown } | null | undefined, feature: EntitlementFeatureKey): boolean {
  const features = Array.isArray(plan?.features) ? plan?.features : [];
  return features.includes(feature);
}

/** Whether a user holds an implemented feature right now. */
export async function hasEntitlement(
  userId: string,
  feature: EntitlementFeatureKey,
): Promise<boolean> {
  const catalog = ENTITLEMENT_CATALOG[feature];
  if (!catalog.implemented) return false;

  const now = new Date();
  const [subscription, rows] = await Promise.all([
    db.subscription.findFirst({
      where: {
        userId,
        status: { in: ["ACTIVE", "CANCELLED", "PAST_DUE", "SUSPENDED"] },
        plan: { status: "ACTIVE" },
      },
      orderBy: { createdAt: "desc" },
      select: { status: true, paidThrough: true, plan: { select: { features: true } } },
    }),
    db.entitlement.findMany({
      where: { userId, feature },
      select: { status: true, expiresAt: true },
    }),
  ]);
  const eligibleSubscription =
    subscription && planGrantsFeature(subscription.plan, feature)
      ? { status: subscription.status, paidThrough: subscription.paidThrough }
      : null;
  return decideEntitlement(eligibleSubscription, rows, now).entitled;
}

/** Server-side bundle used by pages: premium course access for the viewer. */
export async function hasPremiumCourseAccess(userId: string): Promise<boolean> {
  return hasEntitlement(userId, "COURSE_PREMIUM_ACCESS");
}

/**
 * Activates the entitlement set for a plan (called ONLY after verified
 * payment): the subscription row moves ACTIVE and entitlement rows are
 * created for implemented plan features, expiring with the billing period.
 * ONE_TIME purchases create entitlements for their configured duration
 * (interval ONE_TIME grants access until revoked/explicit expiry — here:
 * 365 days, documented).
 */
export async function activateFromPayment(params: {
  userId: string;
  paymentId: string;
  planId: string;
}): Promise<ApiResult<{ subscriptionId: string; expiresAt: Date | null }>> {
  const plan = await db.membershipPlan.findUnique({
    where: { id: params.planId },
    select: {
      id: true,
      interval: true,
      features: true,
      status: true,
      amountMinor: true,
      currency: true,
    },
  });
  if (!plan || plan.status !== "ACTIVE") {
    return fail("CONFLICT", "The selected plan is no longer available.");
  }

  const payment = await db.payment.findUnique({
    where: { id: params.paymentId },
    select: { id: true, status: true, subscriptionId: true, reference: true },
  });
  if (!payment || payment.status !== "SUCCESS") {
    return fail("CONFLICT", "Payment is not verified — access cannot be activated.");
  }

  // Idempotency: `subscriptionId` is only written here, so its presence means
  // this payment was already activated. Returning early prevents duplicate
  // entitlement rows and a repeated call extending the paid period.
  if (payment.subscriptionId) {
    const existing = await db.subscription.findUnique({
      where: { id: payment.subscriptionId },
      select: { id: true, paidThrough: true },
    });
    if (existing) return ok({ subscriptionId: existing.id, expiresAt: existing.paidThrough });
  }

  const now = new Date();
  const expiresAt = addPeriod(now, plan.interval);
  const features = Array.isArray(plan.features)
    ? (plan.features.filter((f) => typeof f === "string") as string[])
    : [];

  const result = await db.$transaction(async (tx) => {
    const subscription = payment.subscriptionId
      ? await tx.subscription.update({
          where: { id: payment.subscriptionId },
          data: {
            status: "ACTIVE" as const,
            startedAt: now,
            currentPeriodStart: now,
            currentPeriodEnd: plan.interval === "ONE_TIME" ? null : expiresAt,
            nextBillingDate: plan.interval === "ONE_TIME" ? null : expiresAt,
            paidThrough: expiresAt,
          },
          select: { id: true },
        })
      : await tx.subscription.create({
          data: {
            userId: params.userId,
            planId: plan.id,
            status: "ACTIVE" as const,
            interval: plan.interval,
            amountMinor: plan.amountMinor,
            currency: plan.currency,
            startedAt: now,
            currentPeriodStart: now,
            currentPeriodEnd: plan.interval === "ONE_TIME" ? null : expiresAt,
            nextBillingDate: plan.interval === "ONE_TIME" ? null : expiresAt,
            paidThrough: expiresAt,
          },
          select: { id: true },
        });

    await tx.payment.update({
      where: { id: payment.id },
      data: { subscriptionId: subscription.id },
    });

    for (const feature of features) {
      if (!(feature in ENTITLEMENT_CATALOG)) continue;
      const catalog = ENTITLEMENT_CATALOG[feature as EntitlementFeatureKey];
      if (!catalog.implemented) continue;
      await tx.entitlement.create({
        data: {
          userId: params.userId,
          feature: feature as EntitlementFeatureKey,
          source: "SUBSCRIPTION" as const,
          status: "ACTIVE" as const,
          startsAt: now,
          expiresAt,
          subscriptionId: subscription.id,
          paymentId: payment.id,
        },
      });
    }

    return { subscriptionId: subscription.id, expiresAt };
  });

  return ok(result);
}

/** Marks expired grants/periods (called opportunistically by reads). */
export async function expireOverdueEntitlements(userId: string): Promise<void> {
  const now = new Date();
  await db.entitlement.updateMany({
    where: { userId, status: "ACTIVE", expiresAt: { lt: now } },
    data: { status: "EXPIRED" },
  });
  await db.subscription.updateMany({
    where: {
      userId,
      status: { in: ["ACTIVE", "PAST_DUE"] },
      paidThrough: { lt: now },
      cancelAtPeriodEnd: false,
    },
    data: { status: "EXPIRED" },
  });
}

/** Admin grant — permission-checked by the caller, audited here. */
export async function adminGrantEntitlement(params: {
  userId: string;
  feature: EntitlementFeatureKey;
  grantedById: string;
  days: number;
  reason: string;
}): Promise<ApiResult<{ id: string }>> {
  const catalog = ENTITLEMENT_CATALOG[params.feature];
  if (!catalog.implemented) {
    return fail("VALIDATION", "That feature is not implemented yet — no entitlement is granted.");
  }
  const expiresAt = new Date();
  expiresAt.setUTCDate(expiresAt.getUTCDate() + Math.max(1, Math.min(params.days, 3650)));
  const entitlement = await db.entitlement.create({
    data: {
      userId: params.userId,
      feature: params.feature,
      source: "ADMIN_GRANT",
      status: "ACTIVE",
      startsAt: new Date(),
      expiresAt,
      grantedById: params.grantedById,
    },
    select: { id: true },
  });
  await writeAudit({
    actorId: params.grantedById,
    action: "entitlement.granted",
    targetType: "user",
    targetId: params.userId,
    metadata: { feature: params.feature, days: params.days, reason: params.reason },
  });
  return ok(entitlement);
}

export async function adminRevokeEntitlement(params: {
  entitlementId: string;
  revokedById: string;
  reason: string;
}): Promise<ApiResult<{ id: string }>> {
  const entitlement = await db.entitlement.findUnique({
    where: { id: params.entitlementId },
    select: { id: true, userId: true },
  });
  if (!entitlement) return fail("NOT_FOUND", "Entitlement not found.");
  await db.entitlement.update({
    where: { id: entitlement.id },
    data: {
      status: "REVOKED",
      revokedAt: new Date(),
      revokedById: params.revokedById,
      revokedReason: params.reason,
    },
  });
  await writeAudit({
    actorId: params.revokedById,
    action: "entitlement.revoked",
    targetType: "user",
    targetId: entitlement.userId,
    metadata: { entitlementId: entitlement.id, reason: params.reason },
  });
  return ok({ id: entitlement.id });
}
