import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { createNotification } from "@/lib/notifications";
import { fail, ok, type ApiResult } from "@/types/api";
import { sendBillingEmail } from "@/modules/billing/emails";
import { activateFromPayment } from "@/modules/billing/entitlements";

/**
 * Gift memberships.
 *
 * The buyer pays through the normal checkout. Once the payment is verified the
 * buyer's access is *not* activated; instead a `GiftMembership` is created and
 * the recipient redeems the code from their own account. Only redemption
 * creates the subscription + entitlements, starting the paid period then.
 */

/** How long an unclaimed gift stays redeemable. */
export const GIFT_REDEMPTION_DAYS = 365;

function appUrl(): string {
  return process.env.APP_URL ?? "http://localhost:3000";
}

export function normalizeGiftCode(input: string): string {
  return input.trim().toUpperCase();
}

/** Human-friendly, high-entropy code (no ambiguous I/O/0/1). */
export function generateGiftCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(12);
  let raw = "";
  for (const byte of bytes) {
    raw += alphabet[byte % alphabet.length] ?? "X";
  }
  return `GIFT-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

/** `ada@example.com` -> `a**@example.com` for public-facing pages. */
export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return email;
  const visible = local.slice(0, 1);
  return `${visible}${"*".repeat(Math.max(2, local.length - 1))}@${domain}`;
}

export function giftExpiryFrom(now: Date): Date {
  const expires = new Date(now);
  expires.setUTCDate(expires.getUTCDate() + GIFT_REDEMPTION_DAYS);
  return expires;
}

export interface GiftFulfillment {
  code: string;
  recipientEmail: string;
  emailDelivered: boolean;
  alreadyExisted: boolean;
}

/**
 * Creates the gift for a verified payment. Idempotent on `paymentId`, so the
 * return page and the webhook can both run it.
 */
export async function fulfillGift(params: {
  userId: string;
  paymentId: string;
  planId: string;
  reference: string;
  recipientEmail: string;
  recipientName?: string | null;
  message?: string | null;
}): Promise<ApiResult<GiftFulfillment>> {
  const existing = await db.giftMembership.findUnique({
    where: { paymentId: params.paymentId },
    select: { code: true, recipientEmail: true },
  });
  if (existing) {
    return ok({
      code: existing.code,
      recipientEmail: existing.recipientEmail,
      emailDelivered: false,
      alreadyExisted: true,
    });
  }

  const plan = await db.membershipPlan.findUnique({
    where: { id: params.planId },
    select: { name: true, interval: true },
  });
  if (!plan) return fail("NOT_FOUND", "The gifted plan no longer exists.");
  const purchaser = await db.user.findUnique({
    where: { id: params.userId },
    select: { name: true, email: true },
  });

  const code = generateGiftCode();
  const now = new Date();
  try {
    await db.giftMembership.create({
      data: {
        code,
        purchaserId: params.userId,
        paymentId: params.paymentId,
        planId: params.planId,
        recipientEmail: params.recipientEmail.trim().toLowerCase(),
        recipientName: params.recipientName?.trim() || null,
        message: params.message?.trim() || null,
        status: "PAID",
        purchasedAt: now,
        expiresAt: giftExpiryFrom(now),
      },
    });
  } catch {
    // Concurrent fulfilment (webhook + return page) — reuse the winner's row.
    const raced = await db.giftMembership.findUnique({
      where: { paymentId: params.paymentId },
      select: { code: true, recipientEmail: true },
    });
    if (!raced) return fail("CONFLICT", "The gift could not be created.");
    return ok({
      code: raced.code,
      recipientEmail: raced.recipientEmail,
      emailDelivered: false,
      alreadyExisted: true,
    });
  }

  const redeemUrl = `${appUrl()}/gift/${code}`;
  const buyerLabel = purchaser?.name?.trim() || "A Nazbeen Academy member";
  const delivery = await sendBillingEmail({
    to: params.recipientEmail,
    subject: `${buyerLabel} sent you a Nazbeen Academy membership`,
    text: [
      `${buyerLabel} bought you ${plan.name}.`,
      params.message?.trim() ? `Message: ${params.message.trim()}` : null,
      "",
      `Redeem it by signing in (or creating a free account) with this email address: ${params.recipientEmail}`,
      redeemUrl,
      "",
      `The gift can be redeemed until ${giftExpiryFrom(now).toISOString().slice(0, 10)}. If you were not expecting this, you can ignore the email.`,
    ]
      .filter((line): line is string => line !== null)
      .join("\n"),
  });

  // The buyer always gets the code, so a failed recipient email is recoverable.
  if (purchaser?.email) {
    await sendBillingEmail({
      to: purchaser.email,
      subject: "Gift membership purchased — Nazbeen Academy",
      text: [
        `Your payment (${params.reference}) is verified and a ${plan.name} gift was created for ${params.recipientEmail}.`,
        `Redemption code: ${code}`,
        redeemUrl,
        "",
        "The recipient redeems it from their own account; membership starts when they do.",
      ].join("\n"),
    });
  }

  await createNotification({
    userId: params.userId,
    type: "PAYMENT_SUCCESS" as const,
    title: "Gift membership purchased",
    message: `A ${plan.name} gift for ${params.recipientEmail} is ready. Code: ${code}. Membership starts when they redeem it.`,
    actionUrl: "/dashboard/billing",
  });

  return ok({
    code,
    recipientEmail: params.recipientEmail,
    emailDelivered: delivery.delivered,
    alreadyExisted: false,
  });
}

export type GiftView = {
  code: string;
  status: "PENDING" | "PAID" | "REDEEMED" | "EXPIRED" | "REFUNDED";
  recipientEmail: string;
  recipientName: string | null;
  message: string | null;
  expiresAt: Date;
  redeemedAt: Date | null;
  planName: string;
  planInterval: string;
  purchaserName: string | null;
};

/** Loads a gift for the redemption page, expiring it opportunistically. */
export async function getGiftByCode(rawCode: string): Promise<GiftView | null> {
  const code = normalizeGiftCode(rawCode);
  if (!code) return null;
  const gift = await db.giftMembership.findUnique({
    where: { code },
    select: {
      id: true,
      code: true,
      status: true,
      recipientEmail: true,
      recipientName: true,
      message: true,
      expiresAt: true,
      redeemedAt: true,
      purchaser: { select: { name: true } },
      plan: { select: { name: true, interval: true } },
    },
  });
  if (!gift) return null;

  const view: GiftView = {
    code: gift.code,
    status: gift.status,
    recipientEmail: gift.recipientEmail,
    recipientName: gift.recipientName,
    message: gift.message,
    expiresAt: gift.expiresAt,
    redeemedAt: gift.redeemedAt,
    planName: gift.plan.name,
    planInterval: gift.plan.interval,
    purchaserName: gift.purchaser.name,
  };

  if (gift.status === "PAID" && gift.expiresAt.getTime() < Date.now()) {
    await db.giftMembership.update({ where: { id: gift.id }, data: { status: "EXPIRED" } });
    return { ...view, status: "EXPIRED" };
  }

  return view;
}

/**
 * Claims a gift for the signed-in account. The account email must match the
 * address the gift was sent to — possession of the code alone is not enough.
 */
export async function redeemGift(params: {
  code: string;
  userId: string;
  userEmail: string;
}): Promise<ApiResult<{ planName: string; expiresAt: Date | null }>> {
  const code = normalizeGiftCode(params.code);
  const gift = await db.giftMembership.findUnique({
    where: { code },
    select: {
      id: true,
      status: true,
      recipientEmail: true,
      expiresAt: true,
      paymentId: true,
      planId: true,
    },
  });
  if (!gift) return fail("NOT_FOUND", "That gift code was not found.");

  if (gift.status === "REDEEMED") return fail("CONFLICT", "This gift has already been redeemed.");
  if (gift.status === "REFUNDED")
    return fail("CONFLICT", "This gift was refunded and can no longer be redeemed.");
  if (gift.status === "EXPIRED" || gift.expiresAt.getTime() < Date.now()) {
    if (gift.status !== "EXPIRED") {
      await db.giftMembership.update({ where: { id: gift.id }, data: { status: "EXPIRED" } });
    }
    return fail("CONFLICT", "This gift has expired.");
  }
  if (gift.status !== "PAID") return fail("CONFLICT", "This gift is not ready to redeem yet.");
  if (gift.recipientEmail.trim().toLowerCase() !== params.userEmail.trim().toLowerCase()) {
    return fail(
      "FORBIDDEN",
      "This gift was sent to a different email address. Sign in with the address that received it.",
    );
  }

  const payment = await db.payment.findUnique({
    where: { id: gift.paymentId },
    select: { status: true },
  });
  if (!payment || payment.status !== "SUCCESS") {
    return fail("CONFLICT", "The gift payment is not verified yet.");
  }

  // Claim the row first so two tabs cannot both activate a subscription.
  const claimed = await db.giftMembership.updateMany({
    where: { id: gift.id, status: "PAID" },
    data: { status: "REDEEMED", redeemedById: params.userId, redeemedAt: new Date() },
  });
  if (claimed.count === 0) return fail("CONFLICT", "This gift has already been redeemed.");

  const activation = await activateFromPayment({
    userId: params.userId,
    paymentId: gift.paymentId,
    planId: gift.planId,
  });
  if (!activation.ok) {
    await db.giftMembership.updateMany({
      where: { id: gift.id, status: "REDEEMED", redeemedById: params.userId },
      data: { status: "PAID", redeemedById: null, redeemedAt: null },
    });
    return fail(activation.error.code, activation.error.message);
  }

  const plan = await db.membershipPlan.findUnique({
    where: { id: gift.planId },
    select: { name: true },
  });
  await createNotification({
    userId: params.userId,
    type: "PAYMENT_SUCCESS" as const,
    title: "Gift membership redeemed",
    message: `Your ${plan?.name ?? "membership"} gift is active.`,
    actionUrl: "/dashboard/billing",
  });
  await sendBillingEmail({
    to: params.userEmail,
    subject: "Your gift membership is active — Nazbeen Academy",
    text: `Your ${plan?.name ?? "membership"} gift has been redeemed and is now active. You can see the details in Billing.`,
  });

  return ok({
    planName: plan?.name ?? "Membership",
    expiresAt: activation.data.expiresAt,
  });
}

/** Marks unclaimed gifts past their deadline as EXPIRED (maintenance job). */
export async function expireGifts(now: Date = new Date()): Promise<number> {
  const result = await db.giftMembership.updateMany({
    where: { status: "PAID", expiresAt: { lt: now } },
    data: { status: "EXPIRED" },
  });
  return result.count;
}
