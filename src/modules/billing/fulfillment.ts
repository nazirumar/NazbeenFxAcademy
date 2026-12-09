import "server-only";
import type { Prisma } from "@prisma/client";
import { ok, type ApiResult } from "@/types/api";
import { activateFromPayment } from "@/modules/billing/entitlements";
import { fulfillGift } from "@/modules/billing/gifts";

/**
 * Routes a verified payment to the right outcome:
 *
 * - a normal purchase activates the buyer's subscription + entitlements;
 * - a gift purchase creates the gift instead, so the buyer is not granted the
 *   membership they bought for someone else.
 *
 * Both branches are idempotent, because the return page and the webhook can
 * settle the same payment concurrently.
 */
export type FulfillmentResult =
  | { kind: "subscription"; activated: boolean }
  | {
      kind: "gift";
      giftSent: boolean;
      giftCode: string;
      recipientEmail: string;
      emailDelivered: boolean;
    };

export async function fulfillPaidPayment(params: {
  userId: string;
  paymentId: string;
  planId: string;
  reference: string;
  metadata: Prisma.JsonValue | null;
}): Promise<ApiResult<FulfillmentResult>> {
  const meta =
    params.metadata && typeof params.metadata === "object" && !Array.isArray(params.metadata)
      ? (params.metadata as Record<string, unknown>)
      : {};
  const giftEmail =
    typeof meta.giftRecipientEmail === "string" ? meta.giftRecipientEmail.trim() : "";

  if (giftEmail) {
    const gift = await fulfillGift({
      userId: params.userId,
      paymentId: params.paymentId,
      planId: params.planId,
      reference: params.reference,
      recipientEmail: giftEmail,
      recipientName: typeof meta.giftRecipientName === "string" ? meta.giftRecipientName : null,
      message: typeof meta.giftMessage === "string" ? meta.giftMessage : null,
    });
    if (!gift.ok) return gift;
    return ok({
      kind: "gift",
      giftSent: true,
      giftCode: gift.data.code,
      recipientEmail: gift.data.recipientEmail,
      emailDelivered: gift.data.emailDelivered,
    });
  }

  const activation = await activateFromPayment({
    userId: params.userId,
    paymentId: params.paymentId,
    planId: params.planId,
  });
  if (!activation.ok) return activation;
  return ok({ kind: "subscription", activated: true });
}
