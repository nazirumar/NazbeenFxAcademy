import { NextResponse } from "next/server";
import { verifyWebhookSignature } from "@/modules/billing/paystack";
import { processWebhookEvent } from "@/modules/billing/service";
import { rateLimit } from "@/lib/rate-limit";

/**
 * Paystack webhook endpoint.
 *
 * - Reads the RAW body and verifies the HMAC-SHA512 signature (timing-safe)
 *   against PAYSTACK_SECRET_KEY. Invalid signatures are rejected with 401.
 * - Persists the event before processing (payloadHash unique → duplicate
 *   deliveries are skipped) and returns 200 quickly per provider guidance.
 * - Processing is idempotent and out-of-order-safe (state transitions are
 *   guarded by current status before every write).
 */
export async function POST(request: Request): Promise<Response> {
  const secretKey = process.env.PAYSTACK_SECRET_KEY ?? null;
  if (!secretKey) {
    // No key configured: acknowledge to stop provider retries, record nothing.
    return NextResponse.json({ ok: true, message: "Webhook receiving not configured" });
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const limited = await rateLimit(`webhook:paystack:${ip}`, { limit: 120, windowMs: 60 * 60_000 });
  if (!limited.allowed) {
    return NextResponse.json({ ok: false, error: { code: "RATE_LIMITED", message: "Too many requests." } }, { status: 429 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-paystack-signature");
  const signatureValid = verifyWebhookSignature(rawBody, signature, secretKey);
  if (!signatureValid) {
    return NextResponse.json({ ok: false, error: { code: "UNAUTHORIZED", message: "Invalid signature." } }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ ok: false, error: { code: "BAD_REQUEST", message: "Invalid JSON." } }, { status: 400 });
  }
  const eventType = (payload as { event?: string })?.event;
  if (typeof eventType !== "string" || eventType.length === 0 || eventType.length > 100) {
    return NextResponse.json({ ok: false, error: { code: "BAD_REQUEST", message: "Missing event type." } }, { status: 400 });
  }

  const result = await processWebhookEvent({
    provider: "PAYSTACK",
    eventType,
    rawBody,
    signatureValid,
    payload,
  });

  // Always 200 for valid signatures (including SKIPPED/FAILED processing) so
  // the provider does not hammer retries; failures are recorded for retry.
  return NextResponse.json({ ok: true, ...result });
}
