import { afterAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { config } from "dotenv";

/**
 * Coupon + gift bookkeeping against the REAL database.
 *
 * Both flows are settled by two independent callers (the return page and the
 * provider webhook), so the only thing this test proves is idempotency: a
 * repeated settlement must not duplicate redemption rows, subscriptions or
 * entitlements, and a gift can only be claimed once.
 *
 * No real money or email is involved — the payment rows are created directly
 * in SUCCESS state because verification itself is covered elsewhere.
 */

config();
// `tests/setup.ts` installs a placeholder localhost URL so env validation can
// load. DB tests must use the real database from `.env` instead.
const envFileUrl = readFileSync(".env", "utf8").match(/^DATABASE_URL="([^"]+)"/m)?.[1];
if (envFileUrl) process.env.DATABASE_URL = envFileUrl;

vi.mock("@/lib/authorization", async () => {
  const actual = await import("@/modules/auth/roles");
  return {
    requireAuthenticatedUser: async () => {
      throw new Error("use direct service calls");
    },
    getCurrentUser: async () => {
      throw new Error("not under test");
    },
    hasPermission: actual.hasPermission,
    hasMinimumRole: actual.hasMinimumRole,
    hasRole: actual.hasRole,
  };
});

const { PrismaClient } = await import("@prisma/client");
const db = new PrismaClient();
const coupons = await import("@/modules/billing/coupons");
const gifts = await import("@/modules/billing/gifts");

const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
const userIds: string[] = [];
const planIds: string[] = [];
const paymentIds: string[] = [];
const couponIds: string[] = [];

async function makeUser(tag: string) {
  const user = await db.user.create({
    data: { email: `billing-${tag}-${stamp}@test.example`, name: `Billing ${tag}` },
    select: { id: true, email: true },
  });
  userIds.push(user.id);
  return user;
}

async function makePlan(slugTag: string) {
  const plan = await db.membershipPlan.create({
    data: {
      slug: `test-${slugTag}-${stamp}`,
      name: `Test ${slugTag}`,
      description: "Integration test plan",
      currency: "NGN",
      amountMinor: 100_000,
      interval: "MONTHLY",
      features: [],
    },
    select: { id: true, slug: true },
  });
  planIds.push(plan.id);
  return plan;
}

async function makePayment(params: {
  userId: string;
  planId: string;
  couponId?: string;
  discountMinor?: number;
}) {
  const payment = await db.payment.create({
    data: {
      userId: params.userId,
      planId: params.planId,
      provider: "PAYSTACK",
      reference: `TEST-${stamp}-${Math.random().toString(36).slice(2, 8)}`,
      status: "SUCCESS",
      amountMinor: 100_000 - (params.discountMinor ?? 0),
      currency: "NGN",
      discountMinor: params.discountMinor ?? 0,
      couponId: params.couponId ?? null,
      paidAt: new Date(),
    },
    select: { id: true, reference: true },
  });
  paymentIds.push(payment.id);
  return payment;
}

afterAll(async () => {
  await db.giftMembership.deleteMany({ where: { purchaserId: { in: userIds } } });
  await db.couponRedemption.deleteMany({ where: { userId: { in: userIds } } });
  await db.entitlement.deleteMany({ where: { userId: { in: userIds } } });
  await db.subscription.deleteMany({ where: { userId: { in: userIds } } });
  await db.payment.deleteMany({ where: { id: { in: paymentIds } } });
  await db.notification.deleteMany({ where: { userId: { in: userIds } } });
  await db.coupon.deleteMany({ where: { id: { in: couponIds } } });
  await db.membershipPlan.deleteMany({ where: { id: { in: planIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await db.$disconnect();
});

describe("coupon redemption idempotency", () => {
  it("records exactly one redemption when return page and webhook both settle", async () => {
    const user = await makeUser("coupon");
    const plan = await makePlan("coupon");
    const coupon = await db.coupon.create({
      data: {
        code: `TESTCOUPON${stamp
          .replace(/[^A-Z0-9]/gi, "")
          .slice(0, 8)
          .toUpperCase()}`,
        kind: "PERCENT",
        percentOff: 10,
        maxRedemptionsPerUser: 1,
      },
      select: { id: true },
    });
    couponIds.push(coupon.id);
    const payment = await makePayment({
      userId: user.id,
      planId: plan.id,
      couponId: coupon.id,
      discountMinor: 10_000,
    });

    await coupons.recordCouponRedemption(payment.id);
    await coupons.recordCouponRedemption(payment.id);

    const redemptions = await db.couponRedemption.findMany({
      where: { paymentId: payment.id },
      select: { couponId: true, userId: true, amountOffMinor: true },
    });
    expect(redemptions).toHaveLength(1);
    expect(redemptions[0]).toMatchObject({
      couponId: coupon.id,
      userId: user.id,
      amountOffMinor: 10_000,
    });
  }, 60_000);
});

describe("gift redemption", () => {
  it("activates the recipient exactly once and rejects a second claim", async () => {
    const purchaser = await makeUser("gift-buyer");
    const recipient = await makeUser("gift-recipient");
    const plan = await makePlan("gift");
    const payment = await makePayment({ userId: purchaser.id, planId: plan.id });

    const gift = await db.giftMembership.create({
      data: {
        code: gifts.generateGiftCode(),
        purchaserId: purchaser.id,
        paymentId: payment.id,
        planId: plan.id,
        recipientEmail: recipient.email,
        status: "PAID",
        purchasedAt: new Date(),
        expiresAt: gifts.giftExpiryFrom(new Date()),
      },
      select: { code: true },
    });

    const first = await gifts.redeemGift({
      code: gift.code,
      userId: recipient.id,
      userEmail: recipient.email,
    });
    expect(first.ok).toBe(true);

    const second = await gifts.redeemGift({
      code: gift.code,
      userId: recipient.id,
      userEmail: recipient.email,
    });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error.code).toBe("CONFLICT");

    const subscriptions = await db.subscription.findMany({
      where: { userId: recipient.id },
      select: { id: true, status: true, paidThrough: true },
    });
    expect(subscriptions).toHaveLength(1);
    const active = subscriptions[0]!;
    expect(active.status).toBe("ACTIVE");
    expect(active.paidThrough).not.toBeNull();

    const stored = await db.giftMembership.findUnique({
      where: { code: gift.code },
      select: { status: true, redeemedById: true, redeemedAt: true },
    });
    expect(stored?.status).toBe("REDEEMED");
    expect(stored?.redeemedById).toBe(recipient.id);
    expect(stored?.redeemedAt).not.toBeNull();
  }, 60_000);

  it("refuses redemption by a different account", async () => {
    const purchaser = await makeUser("gift-mismatch-buyer");
    const recipient = await makeUser("gift-mismatch-recipient");
    const stranger = await makeUser("gift-stranger");
    const plan = await makePlan("gift-mismatch");
    const payment = await makePayment({ userId: purchaser.id, planId: plan.id });

    const gift = await db.giftMembership.create({
      data: {
        code: gifts.generateGiftCode(),
        purchaserId: purchaser.id,
        paymentId: payment.id,
        planId: plan.id,
        recipientEmail: recipient.email,
        status: "PAID",
        purchasedAt: new Date(),
        expiresAt: gifts.giftExpiryFrom(new Date()),
      },
      select: { code: true },
    });

    const attempt = await gifts.redeemGift({
      code: gift.code,
      userId: stranger.id,
      userEmail: stranger.email,
    });
    expect(attempt.ok).toBe(false);
    if (!attempt.ok) expect(attempt.error.code).toBe("FORBIDDEN");

    const subscriptions = await db.subscription.count({ where: { userId: stranger.id } });
    expect(subscriptions).toBe(0);
  }, 60_000);
});
