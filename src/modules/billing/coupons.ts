import "server-only";
import { db } from "@/lib/db";
import { fail, ok, type ApiResult } from "@/types/api";

/**
 * Discount coupons.
 *
 * A coupon only ever changes the amount the provider is asked to charge; the
 * discounted total is written to `Payment.amountMinor` *before* initialization,
 * so the existing amount/currency association check on verification keeps
 * working unchanged. Discounts that would reduce a plan to zero are refused —
 * Paystack cannot charge a zero-amount transaction.
 *
 * Redemption limits count both fulfilled redemptions and still-pending
 * checkouts created in the last 30 minutes, which reserves a slot while the
 * customer is on the provider's page without pretending the payment happened.
 */

export const COUPON_PENDING_WINDOW_MS = 30 * 60_000;

/** Normalizes user input: trim, uppercase, strip whitespace and punctuation. */
export function normalizeCouponCode(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "");
}

export type CouponRecord = {
  id: string;
  code: string;
  description: string | null;
  kind: "PERCENT" | "FIXED";
  percentOff: number | null;
  amountOffMinor: number | null;
  currency: string | null;
  planSlugs: string[];
  maxRedemptions: number | null;
  maxRedemptionsPerUser: number;
  startsAt: Date | null;
  endsAt: Date | null;
  status: "ACTIVE" | "INACTIVE";
};

export type CouponPlan = {
  id: string;
  slug: string;
  currency: string;
  amountMinor: number;
};

export interface CouponEvaluationInput {
  coupon: CouponRecord;
  plan: CouponPlan;
  redemptionsTotal: number;
  redemptionsByUser: number;
  /** Pending checkouts that have reserved a slot but not completed. */
  pendingTotal?: number;
  pendingByUser?: number;
  now?: Date;
}

export interface CouponDiscount {
  code: string;
  description: string | null;
  amountOffMinor: number;
  totalMinor: number;
}

/**
 * Pure eligibility + price calculation. Returns a user-facing reason when the
 * coupon cannot be applied. Never mutates anything.
 */
export function evaluateCoupon(
  input: CouponEvaluationInput,
): { ok: true; discount: CouponDiscount } | { ok: false; reason: string } {
  const { coupon, plan } = input;
  const now = input.now ?? new Date();

  if (coupon.status !== "ACTIVE") {
    return { ok: false, reason: "That code is not active." };
  }
  if (coupon.startsAt && coupon.startsAt.getTime() > now.getTime()) {
    return { ok: false, reason: "That code is not available yet." };
  }
  if (coupon.endsAt && coupon.endsAt.getTime() < now.getTime()) {
    return { ok: false, reason: "That code has expired." };
  }
  if (coupon.planSlugs.length > 0 && !coupon.planSlugs.includes(plan.slug)) {
    return { ok: false, reason: "That code does not apply to this plan." };
  }
  if (plan.amountMinor <= 0) {
    return { ok: false, reason: "This plan is not purchasable right now." };
  }

  const usedTotal = input.redemptionsTotal + (input.pendingTotal ?? 0);
  const usedByUser = input.redemptionsByUser + (input.pendingByUser ?? 0);
  if (coupon.maxRedemptions !== null && usedTotal >= coupon.maxRedemptions) {
    return { ok: false, reason: "That code has reached its redemption limit." };
  }
  if (usedByUser >= coupon.maxRedemptionsPerUser) {
    return { ok: false, reason: "You have already used that code." };
  }

  let amountOffMinor: number;
  if (coupon.kind === "PERCENT") {
    const percent = coupon.percentOff ?? 0;
    if (percent < 1 || percent > 100) {
      return { ok: false, reason: "That code is misconfigured." };
    }
    amountOffMinor = Math.round((plan.amountMinor * percent) / 100);
  } else {
    if (coupon.amountOffMinor === null || coupon.amountOffMinor <= 0) {
      return { ok: false, reason: "That code is misconfigured." };
    }
    if (coupon.currency && coupon.currency !== plan.currency) {
      return { ok: false, reason: "That code is issued in a different currency." };
    }
    amountOffMinor = coupon.amountOffMinor;
  }

  // Clamp to the plan price, then refuse a zero total: the provider needs a
  // positive charge and we will not invent a free-payment path here.
  amountOffMinor = Math.min(amountOffMinor, plan.amountMinor);
  const totalMinor = plan.amountMinor - amountOffMinor;
  if (totalMinor <= 0) {
    return {
      ok: false,
      reason: "That code would reduce this plan to zero, which online checkout cannot process.",
    };
  }

  return {
    ok: true,
    discount: {
      code: coupon.code,
      description: coupon.description,
      amountOffMinor,
      totalMinor,
    },
  };
}

/** Loads an ACTIVE-or-inactive coupon by normalized code (callers decide). */
export async function findCouponByCode(rawCode: string): Promise<CouponRecord | null> {
  const code = normalizeCouponCode(rawCode);
  if (!code) return null;
  return db.coupon.findUnique({
    where: { code },
    select: {
      id: true,
      code: true,
      description: true,
      kind: true,
      percentOff: true,
      amountOffMinor: true,
      currency: true,
      planSlugs: true,
      maxRedemptions: true,
      maxRedemptionsPerUser: true,
      startsAt: true,
      endsAt: true,
      status: true,
    },
  });
}

/** Usage counters used by `evaluateCoupon` (fulfilled + live reservations). */
export async function couponUsage(params: {
  couponId: string;
  userId: string;
  now?: Date;
}): Promise<{ total: number; byUser: number; pendingTotal: number; pendingByUser: number }> {
  const now = params.now ?? new Date();
  const since = new Date(now.getTime() - COUPON_PENDING_WINDOW_MS);
  const [total, byUser, pendingTotal, pendingByUser] = await Promise.all([
    db.couponRedemption.count({ where: { couponId: params.couponId } }),
    db.couponRedemption.count({ where: { couponId: params.couponId, userId: params.userId } }),
    db.payment.count({
      where: { couponId: params.couponId, status: "PENDING", createdAt: { gt: since } },
    }),
    db.payment.count({
      where: {
        couponId: params.couponId,
        userId: params.userId,
        status: "PENDING",
        createdAt: { gt: since },
      },
    }),
  ]);
  return { total, byUser, pendingTotal, pendingByUser };
}

/**
 * Resolves a code against a specific plan for a specific account, returning the
 * server-calculated discount. Used by checkout initialization and the
 * preview endpoint so the UI never computes amounts itself.
 */
export async function resolveCouponForPlan(params: {
  code: string;
  userId: string;
  plan: CouponPlan;
  now?: Date;
}): Promise<ApiResult<CouponDiscount & { couponId: string }>> {
  const coupon = await findCouponByCode(params.code);
  if (!coupon) return fail("NOT_FOUND", "That discount code was not found.");
  const usage = await couponUsage({ couponId: coupon.id, userId: params.userId, now: params.now });
  const evaluation = evaluateCoupon({
    coupon,
    plan: params.plan,
    redemptionsTotal: usage.total,
    redemptionsByUser: usage.byUser,
    pendingTotal: usage.pendingTotal,
    pendingByUser: usage.pendingByUser,
    now: params.now,
  });
  if (!evaluation.ok) return fail("CONFLICT", evaluation.reason);
  return ok({ ...evaluation.discount, couponId: coupon.id });
}

/**
 * Records a fulfilled coupon use for a verified payment. Idempotent: the
 * unique `paymentId` means the webhook and return page can both call it.
 */
export async function recordCouponRedemption(paymentId: string): Promise<void> {
  const payment = await db.payment.findUnique({
    where: { id: paymentId },
    select: { id: true, userId: true, couponId: true, discountMinor: true, status: true },
  });
  if (!payment || !payment.couponId || payment.discountMinor <= 0) return;
  if (
    payment.status !== "SUCCESS" &&
    payment.status !== "PARTIALLY_REFUNDED" &&
    payment.status !== "REFUNDED"
  ) {
    return;
  }
  await db.couponRedemption.upsert({
    where: { paymentId: payment.id },
    create: {
      couponId: payment.couponId,
      userId: payment.userId,
      paymentId: payment.id,
      amountOffMinor: payment.discountMinor,
    },
    update: {},
  });
}
