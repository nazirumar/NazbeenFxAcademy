import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { recordActivity } from "@/lib/activity";
import { createNotification } from "@/lib/notifications";
import { fail, ok, type ApiResult } from "@/types/api";
import { PaymentProvider } from "@/modules/billing/paystack";
import { effectivePrice, generatePaymentReference, addPeriod, formatMinor } from "@/modules/billing/money";
import { fulfillPaidPayment } from "@/modules/billing/fulfillment";
import {
  normalizeCouponCode,
  recordCouponRedemption,
  resolveCouponForPlan,
} from "@/modules/billing/coupons";
import { sendBillingEmail } from "@/modules/billing/emails";
import { hasMinimumRole } from "@/modules/auth/roles";

/**
 * Billing service — checkout, verification, webhook handling, subscription
 * lifecycle, refunds. All amounts come from server-side plan records; a
 * success redirect is never proof of payment.
 */

export function getProvider(): PaymentProvider {
  return new PaymentProvider();
}

function appUrl(): string {
  return process.env.APP_URL ?? "http://localhost:3000";
}

export interface CheckoutInitResult {
  authorizationUrl: string | null;
  reference: string;
  configured: boolean;
  amountMinor: number;
  discountMinor: number;
  message?: string;
}

export interface GiftCheckoutInput {
  recipientEmail: string;
  recipientName?: string;
  message?: string;
}

/**
 * Creates the pending payment and initializes the provider transaction.
 * Amount/currency are taken from the DB plan record — never from the client.
 * Coupons are resolved and applied here so the provider is initialized with
 * the discounted total that verification will later compare against.
 */
export async function initializeCheckout(params: {
  userId: string;
  email: string;
  planSlug: string;
  couponCode?: string;
  gift?: GiftCheckoutInput;
}): Promise<ApiResult<CheckoutInitResult>> {
  const provider = getProvider();
  if (!provider.isConfigured()) {
    return ok({
      authorizationUrl: null,
      reference: "",
      configured: false,
      amountMinor: 0,
      discountMinor: 0,
      message:
        "Online payments are not configured in this environment yet. The pricing page shows the plans, but checkout cannot start — no fake payment flows are simulated.",
    });
  }

  const plan = await db.membershipPlan.findUnique({
    where: { slug: params.planSlug },
    select: {
      id: true,
      slug: true,
      name: true,
      currency: true,
      amountMinor: true,
      promoAmountMinor: true,
      promoStartsAt: true,
      promoEndsAt: true,
      interval: true,
      status: true,
      isPublic: true,
      providerPlanCode: true,
    },
  });
  if (!plan || plan.status !== "ACTIVE" || !plan.isPublic) {
    return fail("NOT_FOUND", "This plan is not available.");
  }
  const price = effectivePrice(plan);
  if (price.amountMinor <= 0) {
    return fail("CONFLICT", "This plan is not purchasable right now.");
  }

  // Gift intent: validated here as well as in the API route, because checkout
  // can also be initialized by other server callers.
  const gift = params.gift
    ? {
        giftRecipientEmail: params.gift.recipientEmail.trim().toLowerCase(),
        giftRecipientName: params.gift.recipientName?.trim().slice(0, 80) || null,
        giftMessage: params.gift.message?.trim().slice(0, 500) || null,
      }
    : null;
  if (gift && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(gift.giftRecipientEmail)) {
    return fail("VALIDATION", "Enter a valid recipient email address for the gift.");
  }

  // Duplicate-checkout guard: a still-pending payment for the exact same intent
  // (same normalized coupon, same gift recipient) is reused as-is. Matching
  // before re-resolving the coupon matters because the user's own reservation
  // counts against the per-account limit; re-checking first would refuse a
  // legitimate retry after an abandoned attempt.
  const requestedCoupon = params.couponCode?.trim() ? normalizeCouponCode(params.couponCode) : null;
  const requestedGift = gift?.giftRecipientEmail ?? null;

  const recent = await db.payment.findMany({
    where: {
      userId: params.userId,
      planId: plan.id,
      status: "PENDING",
      createdAt: { gt: new Date(Date.now() - 30 * 60_000) },
    },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: {
      id: true,
      reference: true,
      providerTransactionId: true,
      metadata: true,
      amountMinor: true,
      discountMinor: true,
      couponId: true,
    },
  });
  const pending = recent.find((candidate) => {
    const meta =
      candidate.metadata &&
      typeof candidate.metadata === "object" &&
      !Array.isArray(candidate.metadata)
        ? (candidate.metadata as Record<string, unknown>)
        : {};
    const candidateCoupon = typeof meta.couponCode === "string" ? meta.couponCode : null;
    const candidateGift =
      typeof meta.giftRecipientEmail === "string" ? meta.giftRecipientEmail : null;
    return candidateCoupon === requestedCoupon && candidateGift === requestedGift;
  });

  let couponId: string | null = pending?.couponId ?? null;
  let couponCode: string | null = requestedCoupon;
  let discountMinor = pending?.discountMinor ?? 0;
  let amountMinor = pending?.amountMinor ?? price.amountMinor;

  if (!pending && params.couponCode?.trim()) {
    const resolved = await resolveCouponForPlan({
      code: params.couponCode,
      userId: params.userId,
      plan: {
        id: plan.id,
        slug: plan.slug,
        currency: plan.currency,
        amountMinor: price.amountMinor,
      },
    });
    if (!resolved.ok) return resolved;
    couponId = resolved.data.couponId;
    couponCode = resolved.data.code;
    discountMinor = resolved.data.amountOffMinor;
    amountMinor = resolved.data.totalMinor;
  }

  const metadata = {
    planSlug: plan.slug,
    planInterval: plan.interval,
    ...(couponCode ? { couponCode } : {}),
    ...(gift
      ? {
          giftRecipientEmail: gift.giftRecipientEmail,
          ...(gift.giftRecipientName ? { giftRecipientName: gift.giftRecipientName } : {}),
          ...(gift.giftMessage ? { giftMessage: gift.giftMessage } : {}),
        }
      : {}),
  };

  const reference = pending?.reference ?? generatePaymentReference();
  if (!pending) {
    await db.payment.create({
      data: {
        userId: params.userId,
        planId: plan.id,
        provider: "PAYSTACK",
        reference,
        status: "PENDING",
        amountMinor,
        currency: plan.currency,
        discountMinor,
        couponId,
        metadata,
      },
      select: { id: true },
    });
  }

  const init = await provider.initializeTransaction({
    email: params.email,
    amountMinor,
    currency: plan.currency,
    reference,
    callbackUrl: `${appUrl()}/checkout/${plan.slug}/return`,
    metadata: {
      userId: params.userId,
      planSlug: plan.slug,
      reference,
      ...(couponCode ? { couponCode } : {}),
      ...(gift ? { giftRecipientEmail: gift.giftRecipientEmail } : {}),
    },
    // Recurring plans normally charge through the provider plan code, which
    // lets the provider manage the billing cycle. A discounted or gifted
    // purchase is a single discounted charge instead (the provider plan would
    // charge its own list amount and start auto-renewal for the wrong person),
    // so renewal for that period is manual from Billing.
    ...(plan.providerPlanCode && plan.interval !== "ONE_TIME" && discountMinor === 0 && !gift
      ? { planCode: plan.providerPlanCode }
      : {}),
  });

  if (!init.ok || !init.data?.authorization_url) {
    await db.payment.updateMany({
      where: { reference, status: "PENDING" },
      data: {
        status: "FAILED",
        failureReason: init.error ?? "Provider initialization failed",
        failedAt: new Date(),
      },
    });
    return fail("PROVIDER_ERROR", "Payment could not be started — please try again shortly.");
  }

  await sendBillingEmail({
    to: params.email,
    subject: "Checkout started — Nazbeen Academy",
    text: `A checkout was started for plan ${plan.name} (${reference}). Complete the payment on Paystack's secure page. If you did not start this, ignore this email.`,
  });

  return ok({
    authorizationUrl: init.data.authorization_url,
    reference,
    configured: true,
    amountMinor,
    discountMinor,
  });
}

export interface VerificationOutcome {
  status: "SUCCESS" | "FAILED" | "PENDING";
  activated: boolean;
  message: string;
  planSlug?: string;
  /** Set when the payment was a gift: the buyer's access is not activated. */
  giftSent?: boolean;
  giftCode?: string;
  giftRecipient?: string;
  giftEmailDelivered?: boolean;
}

/**
 * Authoritative verification: re-fetches the transaction server-side and
 * checks status, amount, currency, and association before activating access.
 * Idempotent — already-processed payments return their stored outcome.
 */
export async function verifyAndProcessPayment(
  userId: string,
  reference: string,
): Promise<ApiResult<VerificationOutcome>> {
  const payment = await db.payment.findUnique({
    where: { reference },
    select: {
      id: true,
      userId: true,
      status: true,
      amountMinor: true,
      currency: true,
      planId: true,
      subscriptionId: true,
      couponId: true,
      metadata: true,
    },
  });
  if (!payment || payment.userId !== userId) {
    return fail("NOT_FOUND", "Payment not found.");
  }
  if (payment.status === "SUCCESS") {
    // Re-running verification must not extend access or duplicate gifts; both
    // fulfillment branches are idempotent on the payment id.
    await recordCouponRedemption(payment.id);
    const outcome = payment.planId
      ? await fulfillPaidPayment({
          userId,
          paymentId: payment.id,
          planId: payment.planId,
          reference,
          metadata: payment.metadata,
        }).catch(() => null)
      : null;
    if (outcome?.ok && outcome.data.kind === "gift") {
      return ok({
        status: "SUCCESS",
        activated: false,
        message: "Payment already verified — the gift is ready.",
        giftSent: true,
        giftCode: outcome.data.giftCode,
        giftRecipient: outcome.data.recipientEmail,
        giftEmailDelivered: outcome.data.emailDelivered,
      });
    }
    return ok({
      status: "SUCCESS",
      activated: Boolean(outcome?.ok),
      message: "Payment already verified.",
    });
  }
  if (["REFUNDED", "PARTIALLY_REFUNDED"].includes(payment.status)) {
    return ok({ status: "SUCCESS", activated: false, message: "Payment already verified." });
  }
  if (["FAILED", "ABANDONED"].includes(payment.status)) {
    return ok({ status: "FAILED", activated: false, message: "This payment did not complete." });
  }

  const provider = getProvider();
  if (!provider.isConfigured()) {
    return ok({
      status: "PENDING",
      activated: false,
      message: "Payment provider is not configured — the payment stays pending.",
    });
  }
  const result = await provider.verifyTransaction(reference);
  if (!result.ok || !result.data) {
    return ok({
      status: "PENDING",
      activated: false,
      message:
        "Verification is not available right now — the payment stays pending and will be reconciled by webhook.",
    });
  }

  const tx = result.data;
  // Association checks: reference, expected amount, currency, and owner
  // (via metadata userId when present).
  const metaUserId =
    typeof tx.metadata?.userId === "string" ? (tx.metadata.userId as string) : null;
  if (metaUserId && metaUserId !== userId) {
    return fail("FORBIDDEN", "This payment belongs to a different account.");
  }
  if (tx.currency !== payment.currency || tx.amount !== payment.amountMinor) {
    await db.payment.update({
      where: { id: payment.id },
      data: {
        status: "FAILED",
        failureReason: `Amount/currency mismatch: got ${tx.amount}/${tx.currency}`,
        failedAt: new Date(),
      },
    });
    return ok({
      status: "FAILED",
      activated: false,
      message: "Payment verification failed — amount or currency did not match the plan.",
    });
  }

  if (tx.status === "success") {
    const updated = await db.$transaction(async (trx) => {
      const current = await trx.payment.findUnique({
        where: { id: payment.id },
        select: { status: true },
      });
      if (current && ["SUCCESS", "REFUNDED", "PARTIALLY_REFUNDED"].includes(current.status)) {
        return { alreadyProcessed: true as const };
      }
      await trx.payment.update({
        where: { id: payment.id },
        data: {
          status: "SUCCESS",
          providerTransactionId: tx.transaction_id !== undefined ? String(tx.transaction_id) : null,
          amountPaidMinor: tx.amount,
          feesMinor: tx.fees ?? null,
          channel: tx.channel ?? null,
          gatewayResponse: tx.gateway_response ?? null,
          authorizationLast4: tx.authorization?.last4 ?? null,
          authorizationBrand: tx.authorization?.card_type ?? null,
          paidAt: tx.paid_at ? new Date(tx.paid_at) : new Date(),
          verifiedAt: new Date(),
        },
      });
      return { alreadyProcessed: false as const };
    });
    if (updated.alreadyProcessed) {
      await recordCouponRedemption(payment.id);
      const outcome = payment.planId
        ? await fulfillPaidPayment({
            userId,
            paymentId: payment.id,
            planId: payment.planId,
            reference,
            metadata: payment.metadata,
          }).catch(() => null)
        : null;
      return ok({
        status: "SUCCESS",
        activated: outcome?.ok === true && outcome.data.kind === "subscription",
        message: "Payment already verified.",
        ...(outcome?.ok && outcome.data.kind === "gift"
          ? {
              giftSent: true,
              giftCode: outcome.data.giftCode,
              giftRecipient: outcome.data.recipientEmail,
              giftEmailDelivered: outcome.data.emailDelivered,
            }
          : {}),
      });
    }

    await recordCouponRedemption(payment.id);

    let activated = false;
    let planSlug: string | undefined;
    let gift: { code: string; recipientEmail: string; emailDelivered: boolean } | null = null;
    if (payment.planId) {
      const plan = await db.membershipPlan.findUnique({
        where: { id: payment.planId },
        select: { slug: true },
      });
      planSlug = plan?.slug;
      const fulfillment = await fulfillPaidPayment({
        userId,
        paymentId: payment.id,
        planId: payment.planId,
        reference,
        metadata: payment.metadata,
      });
      if (fulfillment.ok && fulfillment.data.kind === "gift") {
        gift = {
          code: fulfillment.data.giftCode,
          recipientEmail: fulfillment.data.recipientEmail,
          emailDelivered: fulfillment.data.emailDelivered,
        };
      } else if (fulfillment.ok && fulfillment.data.kind === "subscription") {
        activated = fulfillment.data.activated;
      }
    }

    const user = await db.user.findUnique({
      where: { id: userId },
      select: { name: true, email: true },
    });
    if (!gift) {
      await createNotification({
        userId,
        type: "PAYMENT_SUCCESS" as const,
        title: "Payment successful",
        message: `Your payment (${reference}) was verified. Membership access is active.`,
        actionUrl: "/dashboard/billing",
      });
    }
    await recordActivity({
      userId,
      activityType: "PAYMENT_SUCCESS" as const,
      description: gift ? `Verified gift payment ${reference}` : `Verified payment ${reference}`,
      relatedEntityId: payment.id,
    });
    if (!gift && user?.email) {
      await sendBillingEmail({
        to: user.email,
        subject: "Payment verified — Nazbeen Academy",
        text: `Your payment (${reference}) was verified and membership access is active. This email is your confirmation record; Paystack also sends an official receipt.`,
      });
    }
    if (gift) {
      return ok({
        status: "SUCCESS",
        activated: false,
        message: "Payment verified — your gift is ready to share.",
        planSlug,
        giftSent: true,
        giftCode: gift.code,
        giftRecipient: gift.recipientEmail,
        giftEmailDelivered: gift.emailDelivered,
      });
    }
    return ok({
      status: "SUCCESS",
      activated,
      message: activated
        ? "Payment verified — your membership is active."
        : "Payment verified — access activation is being finalized.",
      planSlug,
    });
  }

  if (tx.status === "failed" || tx.status === "abandoned") {
    await db.payment.update({
      where: { id: payment.id },
      data: {
        status: tx.status === "failed" ? "FAILED" : "ABANDONED",
        failureReason: tx.gateway_response ?? "Provider reported failure",
        failedAt: new Date(),
      },
    });
    await createNotification({
      userId,
      type: "PAYMENT_FAILED" as const,
      title: "Payment not completed",
      message: `Payment ${reference} did not complete. No access was granted and you were not charged for access.`,
      actionUrl: "/dashboard/billing/history",
    });
    const failedUser = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (failedUser?.email) {
      await sendBillingEmail({
        to: failedUser.email,
        subject: "Payment not completed — Nazbeen Academy",
        text: `Payment ${reference} did not complete. No access was granted. You can retry from the pricing page.`,
      });
    }
    return ok({
      status: "FAILED",
      activated: false,
      message: "The payment did not complete — no access was granted.",
    });
  }

  return ok({ status: "PENDING", activated: false, message: "The payment is still processing." });
}

// ---------------------------------------------------------------------------
// Webhooks
// ---------------------------------------------------------------------------

export interface WebhookProcessResult {
  duplicate: boolean;
  status: "PROCESSED" | "FAILED" | "SKIPPED";
  error?: string;
}

/**
 * Handles one verified webhook event, idempotently. The event row is created
 * BEFORE processing (payloadHash unique) — duplicate deliveries are skipped.
 */
export async function processWebhookEvent(params: {
  provider: string;
  eventType: string;
  rawBody: string;
  signatureValid: boolean;
  payload: unknown;
}): Promise<WebhookProcessResult> {
  const payloadHash = createHash("sha256").update(params.rawBody).digest("hex");
  const data = (params.payload as { data?: Record<string, unknown> })?.data ?? {};
  const reference =
    typeof data.reference === "string"
      ? data.reference
      : data.id !== undefined
        ? String(data.id)
        : null;

  let event;
  try {
    event = await db.webhookEvent.create({
      data: {
        provider: params.provider,
        eventType: params.eventType,
        reference,
        payloadHash,
        signatureValid: params.signatureValid,
        payload: JSON.parse(JSON.stringify(params.payload)) as unknown as Prisma.InputJsonValue,
        status: "RECEIVED",
      },
      select: { id: true },
    });
  } catch {
    // Unique payloadHash violation → duplicate delivery, already persisted.
    return { duplicate: true, status: "PROCESSED" };
  }

  try {
    const outcome = await handleEvent(params.eventType, data, reference);
    await db.webhookEvent.update({
      where: { id: event.id },
      data: {
        status: outcome.status,
        error: outcome.error ?? null,
        attempts: { increment: 1 },
        processedAt: new Date(),
      },
    });
    return { duplicate: false, status: outcome.status, error: outcome.error };
  } catch (error) {
    const message =
      error instanceof Error ? error.message.slice(0, 500) : "Unknown processing error";
    await db.webhookEvent.update({
      where: { id: event.id },
      data: { status: "FAILED", error: message, attempts: { increment: 1 } },
    });
    return { duplicate: false, status: "FAILED", error: message };
  }
}

async function handleEvent(
  eventType: string,
  data: Record<string, unknown>,
  reference: string | null,
): Promise<{ status: "PROCESSED" | "FAILED" | "SKIPPED"; error?: string }> {
  switch (eventType) {
    case "charge.success":
      return handleChargeSuccess(data, reference);
    case "charge.failed":
      return handleChargeFailed(data, reference);
    case "subscription.create":
      return handleSubscriptionCreated(data);
    case "subscription.not_renew":
      return handleSubscriptionNotRenew(data);
    case "subscription.disable":
      return handleSubscriptionDisabled(data);
    case "invoice.payment_failed":
      return handleInvoicePaymentFailed(data);
    case "invoice.create":
    case "invoice.update":
      // Provider-side billing cycle bookkeeping — recorded, no access change.
      return { status: "PROCESSED" };
    case "refund.pending":
    case "refund.processed":
    case "refund.failed":
      return handleRefundEvent(eventType, data);
    default:
      // Documented event we deliberately do not act on.
      return { status: "SKIPPED" };
  }
}

async function findPaymentByReference(reference: string | null) {
  if (!reference) return null;
  return db.payment.findUnique({
    where: { reference },
    select: {
      id: true,
      userId: true,
      planId: true,
      status: true,
      amountMinor: true,
      currency: true,
      subscriptionId: true,
      providerTransactionId: true,
      couponId: true,
      metadata: true,
    },
  });
}

/** charge.success — verify-before-value: re-check via the Verify API. */
async function handleChargeSuccess(
  data: Record<string, unknown>,
  reference: string | null,
): Promise<{ status: "PROCESSED" | "FAILED" | "SKIPPED"; error?: string }> {
  const payment = await findPaymentByReference(reference);
  if (!payment) return { status: "SKIPPED" };
  if (["SUCCESS", "REFUNDED", "PARTIALLY_REFUNDED"].includes(payment.status)) {
    // Idempotent settlement in case the return page marked SUCCESS but died
    // before fulfillment completed.
    if (payment.status === "SUCCESS" && payment.planId) {
      await recordCouponRedemption(payment.id);
      await fulfillPaidPayment({
        userId: payment.userId,
        paymentId: payment.id,
        planId: payment.planId,
        reference: reference!,
        metadata: payment.metadata,
      }).catch(() => null);
    }
    return { status: "PROCESSED" };
  }

  const provider = getProvider();
  if (provider.isConfigured()) {
    const verify = await provider.verifyTransaction(reference!);
    if (!verify.ok || !verify.data) {
      return { status: "FAILED", error: "Verify call failed during charge.success handling" };
    }
    const tx = verify.data;
    const metaUserId =
      typeof tx.metadata?.userId === "string" ? (tx.metadata.userId as string) : null;
    if (
      tx.status !== "success" ||
      tx.currency !== payment.currency ||
      tx.amount !== payment.amountMinor ||
      (metaUserId !== null && metaUserId !== payment.userId)
    ) {
      await db.payment.update({
        where: { id: payment.id },
        data: { status: "FAILED", failureReason: "Webhook/verify mismatch", failedAt: new Date() },
      });
      return { status: "PROCESSED" };
    }
    await db.payment.update({
      where: { id: payment.id },
      data: {
        status: "SUCCESS",
        providerTransactionId: tx.transaction_id !== undefined ? String(tx.transaction_id) : null,
        amountPaidMinor: tx.amount,
        feesMinor: tx.fees ?? null,
        channel: tx.channel ?? null,
        gatewayResponse: tx.gateway_response ?? null,
        authorizationLast4: tx.authorization?.last4 ?? null,
        authorizationBrand: tx.authorization?.card_type ?? null,
        paidAt: tx.paid_at ? new Date(tx.paid_at) : new Date(),
        verifiedAt: new Date(),
      },
    });
    if (payment.planId) {
      await recordCouponRedemption(payment.id);
      const fulfillment = await fulfillPaidPayment({
        userId: payment.userId,
        paymentId: payment.id,
        planId: payment.planId,
        reference: reference!,
        metadata: payment.metadata,
      });
      if (fulfillment.ok && fulfillment.data.kind === "subscription") {
        await createNotification({
          userId: payment.userId,
          type: "PAYMENT_SUCCESS" as const,
          title: "Payment successful",
          message: `Your payment (${reference}) was verified by webhook reconciliation.`,
          actionUrl: "/dashboard/billing",
        });
      }
    }
    return { status: "PROCESSED" };
  }

  // Provider not configured (test environments): store raw webhook outcome
  // without granting access — verification requires the provider.
  return {
    status: "SKIPPED",
    error: "Provider not configured; verification-first policy blocks activation",
  };
}

async function handleChargeFailed(
  data: Record<string, unknown>,
  reference: string | null,
): Promise<{ status: "PROCESSED" | "FAILED" | "SKIPPED"; error?: string }> {
  const payment = await findPaymentByReference(reference);
  if (!payment || payment.status !== "PENDING") return { status: "PROCESSED" };
  await db.payment.update({
    where: { id: payment.id },
    data: {
      status: "FAILED",
      failureReason:
        typeof data.gateway_response === "string"
          ? data.gateway_response
          : "Provider reported failure",
      failedAt: new Date(),
    },
  });
  await createNotification({
    userId: payment.userId,
    type: "PAYMENT_FAILED" as const,
    title: "Payment not completed",
    message: `Payment ${reference} failed. No access was granted.`,
    actionUrl: "/dashboard/billing/history",
  });
  return { status: "PROCESSED" };
}

function subscriptionCodes(data: Record<string, unknown>): {
  code: string | null;
  emailToken: string | null;
} {
  return {
    code:
      typeof data.subscription_code === "string"
        ? data.subscription_code
        : typeof data.code === "string"
          ? data.code
          : null,
    emailToken: typeof data.email_token === "string" ? data.email_token : null,
  };
}

async function findSubscriptionByProvider(code: string | null) {
  if (!code) return null;
  return db.subscription.findFirst({
    where: { providerSubscriptionCode: code },
    select: {
      id: true,
      userId: true,
      status: true,
      paidThrough: true,
      interval: true,
      providerEmailToken: true,
      startedAt: true,
    },
  });
}

async function handleSubscriptionCreated(
  data: Record<string, unknown>,
): Promise<{ status: "PROCESSED" | "FAILED" | "SKIPPED"; error?: string }> {
  const { code, emailToken } = subscriptionCodes(data);
  const subscription = await findSubscriptionByProvider(code);
  if (!subscription) return { status: "SKIPPED" };
  await db.subscription.update({
    where: { id: subscription.id },
    data: {
      providerSubscriptionCode: code,
      providerEmailToken: emailToken ?? subscription.providerEmailToken,
      status: "ACTIVE",
      startedAt: subscription.startedAt ?? new Date(),
      nextBillingDate:
        typeof data.next_payment_date === "string" ? new Date(data.next_payment_date) : undefined,
    },
  });
  await createNotification({
    userId: subscription.userId,
    type: "PAYMENT_SUCCESS" as const,
    title: "Subscription active",
    message: "Your membership subscription is confirmed with the payment provider.",
    actionUrl: "/dashboard/billing/subscription",
  });
  return { status: "PROCESSED" };
}

/** subscription.not_renew — the member cancelled renewal; keep paid-through access. */
async function handleSubscriptionNotRenew(
  data: Record<string, unknown>,
): Promise<{ status: "PROCESSED" | "FAILED" | "SKIPPED"; error?: string }> {
  const { code } = subscriptionCodes(data);
  const subscription = await findSubscriptionByProvider(code);
  if (!subscription) return { status: "SKIPPED" };
  await db.subscription.update({
    where: { id: subscription.id },
    data: {
      status: "CANCELLED",
      cancelAtPeriodEnd: true,
      cancelledAt: new Date(),
      paidThrough: subscription.paidThrough,
    },
  });
  await createNotification({
    userId: subscription.userId,
    type: "PAYMENT_SUCCESS" as const,
    title: "Renewal cancelled",
    message: "Your subscription will not renew. Access continues until the end of the paid period.",
    actionUrl: "/dashboard/billing/subscription",
  });
  return { status: "PROCESSED" };
}

/** subscription.disable — provider-confirmed cancellation. */
async function handleSubscriptionDisabled(
  data: Record<string, unknown>,
): Promise<{ status: "PROCESSED" | "FAILED" | "SKIPPED"; error?: string }> {
  const { code } = subscriptionCodes(data);
  const subscription = await findSubscriptionByProvider(code);
  if (!subscription) return { status: "SKIPPED" };
  await db.subscription.update({
    where: { id: subscription.id },
    data: { status: "CANCELLED", cancelledAt: new Date(), paidThrough: subscription.paidThrough },
  });
  return { status: "PROCESSED" };
}

/** invoice.payment_failed — renewal failure → PAST_DUE, no new access. */
async function handleInvoicePaymentFailed(
  data: Record<string, unknown>,
): Promise<{ status: "PROCESSED" | "FAILED" | "SKIPPED"; error?: string }> {
  const subscriptionData = (data.subscription ?? {}) as Record<string, unknown>;
  const code =
    typeof subscriptionData.subscription_code === "string"
      ? subscriptionData.subscription_code
      : null;
  const subscription = await findSubscriptionByProvider(code);
  if (!subscription) return { status: "SKIPPED" };
  await db.subscription.update({
    where: { id: subscription.id },
    data: { status: "PAST_DUE" },
  });
  await createNotification({
    userId: subscription.userId,
    type: "PAYMENT_FAILED" as const,
    title: "Renewal payment failed",
    message:
      "Your renewal payment failed. Access continues until the paid period ends — update your payment to avoid interruption.",
    actionUrl: "/dashboard/billing/subscription",
  });
  return { status: "PROCESSED" };
}

async function handleRefundEvent(
  eventType: string,
  data: Record<string, unknown>,
): Promise<{ status: "PROCESSED" | "FAILED" | "SKIPPED"; error?: string }> {
  const providerRefundId = data.id !== undefined ? String(data.id) : null;
  const refund = providerRefundId
    ? await db.refund.findFirst({
        where: { providerRefundId },
        select: { id: true, paymentId: true, amountMinor: true, status: true },
      })
    : null;
  if (!refund) return { status: "SKIPPED" };

  if (eventType === "refund.processed") {
    await db.$transaction(async (tx) => {
      await tx.refund.update({
        where: { id: refund.id },
        data: { status: "PROCESSED", processedAt: new Date() },
      });
      const payment = await tx.payment.findUnique({
        where: { id: refund.paymentId },
        select: {
          id: true,
          refundedMinor: true,
          amountPaidMinor: true,
          userId: true,
          planId: true,
          currency: true,
        },
      });
      if (!payment) return;
      const refunded = payment.refundedMinor + refund.amountMinor;
      const fullyRefunded = payment.amountPaidMinor !== null && refunded >= payment.amountPaidMinor;
      await tx.payment.update({
        where: { id: payment.id },
        data: {
          refundedMinor: refunded,
          status: fullyRefunded ? "REFUNDED" : "PARTIALLY_REFUNDED",
        },
      });
      // Entitlement policy on refund: revoke premium access rows tied to this payment.
      await tx.entitlement.updateMany({
        where: { paymentId: payment.id, status: "ACTIVE" },
        data: { status: "REVOKED", revokedAt: new Date(), revokedReason: "Payment refunded" },
      });
      await tx.subscription.updateMany({
        where: { payments: { some: { id: payment.id } }, status: "ACTIVE" },
        data: { status: "CANCELLED", cancelledAt: new Date() },
      });
      // A refunded gift can no longer be redeemed (or is revoked if redeemed).
      await tx.giftMembership.updateMany({
        where: { paymentId: payment.id, status: { in: ["PENDING", "PAID", "REDEEMED"] } },
        data: { status: "REFUNDED" },
      });
      await createNotification({
        userId: payment.userId,
        type: "PAYMENT_SUCCESS" as const,
        title: "Refund completed",
        message: `Your refund (${formatMinor(refund.amountMinor, payment.currency)}) was completed by the provider. Associated access has been revoked.`,
        actionUrl: "/dashboard/billing/history",
      });
    });
    return { status: "PROCESSED" };
  }
  if (eventType === "refund.failed") {
    await db.refund.update({ where: { id: refund.id }, data: { status: "FAILED" } });
    return { status: "PROCESSED" };
  }
  return { status: "PROCESSED" };
}

// ---------------------------------------------------------------------------
// Subscription cancellation (student-initiated)
// ---------------------------------------------------------------------------

export async function requestCancellation(
  userId: string,
  subscriptionId: string,
): Promise<ApiResult<{ paidThrough: Date | null }>> {
  const subscription = await db.subscription.findFirst({
    where: { id: subscriptionId, userId },
    select: {
      id: true,
      status: true,
      providerSubscriptionCode: true,
      providerEmailToken: true,
      paidThrough: true,
      interval: true,
    },
  });
  if (!subscription) return fail("NOT_FOUND", "Subscription not found.");
  if (!["ACTIVE", "PENDING", "PAST_DUE"].includes(subscription.status)) {
    return fail("CONFLICT", "This subscription is already cancelled or expired.");
  }

  const provider = getProvider();
  if (
    provider.isConfigured() &&
    subscription.providerSubscriptionCode &&
    subscription.providerEmailToken
  ) {
    const result = await provider.disableSubscription(
      subscription.providerSubscriptionCode,
      subscription.providerEmailToken,
    );
    if (!result.ok) {
      return fail(
        "PROVIDER_ERROR",
        "The provider could not cancel the subscription — please try again or contact support.",
      );
    }
  } else if (provider.isConfigured() && subscription.providerSubscriptionCode) {
    return fail("CONFLICT", "Provider cancellation details are still syncing — try again shortly.");
  }

  const paidThrough =
    subscription.paidThrough ??
    (subscription.interval !== "ONE_TIME" ? addPeriod(new Date(), subscription.interval) : null);
  await db.subscription.update({
    where: { id: subscription.id },
    data: { status: "CANCELLED", cancelAtPeriodEnd: true, cancelledAt: new Date(), paidThrough },
  });
  await writeAudit({
    actorId: userId,
    action: "subscription.cancelled",
    targetType: "subscription",
    targetId: subscription.id,
    metadata: { paidThrough: paidThrough?.toISOString() ?? null },
  });
  await createNotification({
    userId,
    type: "PAYMENT_SUCCESS" as const,
    title: "Subscription cancelled",
    message: paidThrough
      ? `Cancellation confirmed. Access continues until ${paidThrough.toISOString().slice(0, 10)} (paid-through policy).`
      : "Cancellation confirmed.",
    actionUrl: "/dashboard/billing/subscription",
  });
  return ok({ paidThrough });
}

// ---------------------------------------------------------------------------
// Admin refunds
// ---------------------------------------------------------------------------

export async function requestRefund(params: {
  adminId: string;
  paymentId: string;
  amountMinor?: number;
  reason: string;
}): Promise<ApiResult<{ refundId: string; status: string }>> {
  const payment = await db.payment.findUnique({
    where: { id: params.paymentId },
    select: {
      id: true,
      reference: true,
      status: true,
      providerTransactionId: true,
      amountPaidMinor: true,
      refundedMinor: true,
      currency: true,
    },
  });
  if (!payment) return fail("NOT_FOUND", "Payment not found.");
  if (!["SUCCESS", "PARTIALLY_REFUNDED"].includes(payment.status)) {
    return fail("CONFLICT", "Only verified successful payments can be refunded.");
  }
  if (!params.reason.trim()) return fail("VALIDATION", "A reason is required.");
  if (!payment.providerTransactionId) {
    return fail("CONFLICT", "The provider transaction id is missing — refund cannot be requested.");
  }

  const amountMinor = params.amountMinor ?? (payment.amountPaidMinor ?? 0) - payment.refundedMinor;
  if (
    amountMinor <= 0 ||
    (payment.amountPaidMinor !== null &&
      payment.refundedMinor + amountMinor > payment.amountPaidMinor)
  ) {
    return fail("VALIDATION", "Refund amount exceeds the refundable remainder.");
  }

  const provider = getProvider();
  let providerRefundId: string | null = null;
  let status: "PENDING" | "PROCESSED" | "FAILED" = "PENDING";

  if (provider.isConfigured()) {
    const result = await provider.createRefund({
      transactionId: payment.providerTransactionId,
      amountMinor,
      note: params.reason.slice(0, 200),
    });
    if (!result.ok) return fail("PROVIDER_ERROR", "The provider rejected the refund request.");
    providerRefundId = result.data?.id !== undefined ? String(result.data.id) : null;
    status = result.data?.status === "processed" ? "PROCESSED" : "PENDING";
  }

  const refund = await db.refund.create({
    data: {
      paymentId: payment.id,
      providerRefundId,
      amountMinor,
      currency: payment.currency,
      status,
      reason: params.reason.slice(0, 500),
      requestedById: params.adminId,
      ...(status === "PROCESSED" ? { processedAt: new Date() } : {}),
    },
    select: { id: true, status: true },
  });

  // Provider-confirmed immediate processing: settle local state now so access/payment
  // totals are not left inconsistent if no follow-up webhook arrives.
  if (status === "PROCESSED") {
    await db.$transaction(async (tx) => {
      const current = await tx.payment.findUnique({
        where: { id: payment.id },
        select: { id: true, refundedMinor: true, amountPaidMinor: true, userId: true },
      });
      if (!current) return;
      const refunded = current.refundedMinor + amountMinor;
      const fullyRefunded = current.amountPaidMinor !== null && refunded >= current.amountPaidMinor;
      await tx.payment.update({
        where: { id: current.id },
        data: { refundedMinor: refunded, status: fullyRefunded ? "REFUNDED" : "PARTIALLY_REFUNDED" },
      });
      await tx.entitlement.updateMany({
        where: { paymentId: current.id, status: "ACTIVE" },
        data: { status: "REVOKED", revokedAt: new Date(), revokedReason: "Payment refunded" },
      });
      await tx.subscription.updateMany({
        where: { payments: { some: { id: current.id } }, status: "ACTIVE" },
        data: { status: "CANCELLED", cancelledAt: new Date() },
      });
      await tx.giftMembership.updateMany({
        where: { paymentId: current.id, status: { in: ["PENDING", "PAID", "REDEEMED"] } },
        data: { status: "REFUNDED" },
      });
      await createNotification({
        userId: current.userId,
        type: "PAYMENT_SUCCESS" as const,
        title: "Refund completed",
        message: `Your refund (${formatMinor(amountMinor, payment.currency)}) was completed. Associated access has been revoked.`,
        actionUrl: "/dashboard/billing/history",
      });
    });
  }
  const refundPayment = await db.payment.findUnique({
    where: { id: params.paymentId },
    select: { userId: true, reference: true },
  });
  if (refundPayment) {
    const refundTarget = await db.user.findUnique({
      where: { id: refundPayment.userId },
      select: { email: true },
    });
    if (refundTarget?.email) {
      await sendBillingEmail({
        to: refundTarget.email,
        subject: "Refund requested — Nazbeen Academy",
        text: `A refund of ${formatMinor(amountMinor, payment.currency)} for payment ${payment.reference} was requested. You will receive a confirmation email when the provider completes it.`,
      });
    }
  }
  await writeAudit({
    actorId: params.adminId,
    action: "refund.requested",
    targetType: "payment",
    targetId: payment.id,
    metadata: { refundId: refund.id, amountMinor, reason: params.reason.slice(0, 200) },
  });
  return ok({ refundId: refund.id, status: refund.status });
}

// ---------------------------------------------------------------------------
// Reconciliation (admin)
// ---------------------------------------------------------------------------

export async function reconcilePayment(
  adminId: string,
  paymentId: string,
): Promise<ApiResult<{ status: string; message: string }>> {
  const payment = await db.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true,
      reference: true,
      status: true,
      userId: true,
      planId: true,
      amountMinor: true,
      currency: true,
      metadata: true,
    },
  });
  if (!payment) return fail("NOT_FOUND", "Payment not found.");
  const provider = getProvider();
  if (!provider.isConfigured()) return fail("CONFLICT", "Payment provider is not configured.");

  const result = await provider.verifyTransaction(payment.reference);
  if (!result.ok || !result.data) {
    return fail("PROVIDER_ERROR", "Provider verification failed.");
  }
  const tx = result.data;
  const metaUserId =
    typeof tx.metadata?.userId === "string" ? (tx.metadata.userId as string) : null;
  if (tx.currency !== payment.currency || tx.amount !== payment.amountMinor) {
    return fail("CONFLICT", "Provider amount/currency does not match the local payment record.");
  }
  if (metaUserId && metaUserId !== payment.userId) {
    return fail("CONFLICT", "Provider transaction owner does not match the local payment record.");
  }

  const target =
    tx.status === "success" ? "SUCCESS" : tx.status === "failed" ? "FAILED" : "PENDING";
  if (target !== payment.status) {
    // Refunded payments must not be re-activated by reconciliation.
    if (["REFUNDED", "PARTIALLY_REFUNDED"].includes(payment.status) && target === "SUCCESS") {
      return fail("CONFLICT", "A refunded payment cannot be reconciled back to SUCCESS.");
    }
    await db.payment.update({
      where: { id: payment.id },
      data: {
        status: target,
        providerTransactionId: tx.transaction_id !== undefined ? String(tx.transaction_id) : null,
        amountPaidMinor: tx.amount,
        feesMinor: tx.fees ?? null,
        verifiedAt: target === "SUCCESS" ? new Date() : null,
        failedAt: target === "FAILED" ? new Date() : null,
        failureReason:
          target === "FAILED" ? (tx.gateway_response ?? "Provider reported failure") : null,
      },
    });
    if (target === "SUCCESS" && payment.planId) {
      await recordCouponRedemption(payment.id);
      await fulfillPaidPayment({
        userId: payment.userId,
        paymentId: payment.id,
        planId: payment.planId,
        reference: payment.reference,
        metadata: payment.metadata,
      });
    }
    await writeAudit({
      actorId: adminId,
      action: "payment.reconciled",
      targetType: "payment",
      targetId: payment.id,
      metadata: { from: payment.status, to: target, providerStatus: tx.status },
    });
    return ok({ status: target, message: `Payment reconciled to ${target}.` });
  }
  return ok({ status: payment.status, message: `Provider agrees: ${payment.status}.` });
}

/** Admin retry for a FAILED webhook event (idempotent by status guards). */
export async function reprocessWebhookEvent(
  adminId: string,
  eventId: string,
): Promise<ApiResult<{ status: string }>> {
  const actor = await db.user.findUnique({ where: { id: adminId }, select: { role: true } });
  if (!actor || !hasMinimumRole({ role: actor.role as never }, "ADMIN")) {
    return fail("FORBIDDEN", "Admin access required.");
  }
  const event = await db.webhookEvent.findUnique({
    where: { id: eventId },
    select: { id: true, eventType: true, payload: true, status: true },
  });
  if (!event) return fail("NOT_FOUND", "Event not found.");
  if (event.status === "PROCESSED") return fail("CONFLICT", "Event already processed.");

  try {
    const data = ((event.payload as { data?: Record<string, unknown> })?.data ?? {}) as Record<
      string,
      unknown
    >;
    const reference =
      typeof data.reference === "string"
        ? data.reference
        : data.id !== undefined
          ? String(data.id)
          : null;
    const outcome = await handleEvent(event.eventType, data, reference);
    await db.webhookEvent.update({
      where: { id: eventId },
      data: {
        status: outcome.status,
        error: outcome.error ?? null,
        attempts: { increment: 1 },
        processedAt: new Date(),
      },
    });
    return ok({ status: outcome.status });
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : "Unknown retry error";
    await db.webhookEvent.update({
      where: { id: eventId },
      data: { status: "FAILED", error: message, attempts: { increment: 1 } },
    });
    return fail("INTERNAL", message);
  }
}
