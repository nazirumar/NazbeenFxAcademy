import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { effectivePrice, type EffectivePrice } from "@/modules/billing/money";
import { ENTITLEMENT_CATALOG } from "@/modules/billing/entitlements";

/** Public plan cards for /pricing — real DB data only. */
export const getPublicPlans = cache(async () => {
  const plans = await db.membershipPlan.findMany({
    where: { status: "ACTIVE", isPublic: true },
    orderBy: { displayOrder: "asc" },
  });
  return plans.map((plan) => {
    const price: EffectivePrice = effectivePrice(plan);
    const features = Array.isArray(plan.features)
      ? (plan.features.filter((f) => typeof f === "string") as string[])
      : [];
    return {
      id: plan.id,
      slug: plan.slug,
      name: plan.name,
      description: plan.description,
      currency: plan.currency,
      interval: plan.interval,
      priceMinor: price.amountMinor,
      usingPromo: price.usingPromo,
      listPriceMinor: plan.amountMinor,
      features: features.map((key) => {
        const catalog = ENTITLEMENT_CATALOG[key as keyof typeof ENTITLEMENT_CATALOG];
        return {
          key,
          label: catalog?.label ?? key,
          implemented: catalog?.implemented ?? false,
        };
      }),
    };
  });
});

/** The signed-in user's subscription + recent payments (billing pages). */
export const getBillingOverview = cache(async (userId: string) => {
  const subscription = await db.subscription.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      status: true,
      interval: true,
      amountMinor: true,
      currency: true,
      startedAt: true,
      currentPeriodStart: true,
      currentPeriodEnd: true,
      nextBillingDate: true,
      cancelAtPeriodEnd: true,
      cancelledAt: true,
      paidThrough: true,
      provider: true,
      plan: { select: { name: true, slug: true, description: true } },
    },
  });

  const payments = await db.payment.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: {
      id: true,
      reference: true,
      status: true,
      amountMinor: true,
      currency: true,
      amountPaidMinor: true,
      feesMinor: true,
      channel: true,
      authorizationBrand: true,
      authorizationLast4: true,
      gatewayResponse: true,
      createdAt: true,
      paidAt: true,
      verifiedAt: true,
      refundedMinor: true,
      plan: { select: { name: true, slug: true } },
    },
  });

  const entitlements = await db.entitlement.findMany({
    where: { userId, status: "ACTIVE" },
    orderBy: { createdAt: "desc" },
    select: { id: true, feature: true, source: true, expiresAt: true, startsAt: true },
  });

  // Gifts the member has bought for someone else — the code stays available
  // here (and in email) so a lost message is never a lost purchase.
  const gifts = await db.giftMembership.findMany({
    where: { purchaserId: userId },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      id: true,
      code: true,
      status: true,
      recipientEmail: true,
      expiresAt: true,
      redeemedAt: true,
      plan: { select: { name: true } },
    },
  });

  return { subscription, payments, entitlements, gifts };
});

/** Count of real enrollments (used on /pricing honesty line). */
export const getEnrollmentCount = cache(async () => {
  return db.courseEnrollment.count();
});
