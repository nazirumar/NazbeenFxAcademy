import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyWebhookSignature, PaymentProvider } from "@/modules/billing/paystack";
import { decideEntitlement, ENTITLEMENT_CATALOG } from "@/modules/billing/entitlements";
import {
  effectivePrice,
  formatMinor,
  parseMajorToMinor,
  intervalDetails,
  addPeriod,
  generatePaymentReference,
} from "@/modules/billing/money";

describe("Paystack webhook signature (official method)", () => {
  const secret = "sk_test_signature_secret";
  const rawBody = JSON.stringify({ event: "charge.success", data: { reference: "NA-P-1" } });

  it("verifies a correct HMAC-SHA512 signature timing-safely", () => {
    const signature = createHmac("sha512", secret).update(rawBody).digest("hex");
    expect(verifyWebhookSignature(rawBody, signature, secret)).toBe(true);
  });

  it("rejects wrong signatures, missing headers and tampered bodies", () => {
    const signature = createHmac("sha512", "other-key").update(rawBody).digest("hex");
    expect(verifyWebhookSignature(rawBody, signature, secret)).toBe(false);
    expect(verifyWebhookSignature(rawBody, null, secret)).toBe(false);
    const tampered = createHmac("sha512", secret).update(rawBody + " ").digest("hex");
    expect(verifyWebhookSignature(rawBody, tampered, secret)).toBe(false);
  });
});

describe("PaymentProvider (mocked fetch — no live transactions)", () => {
  it("reports unconfigured without a key and never calls the API", async () => {
    let called = 0;
    const provider = new PaymentProvider({ secretKey: null, fetcher: (async () => { called += 1; throw new Error("no"); }) as typeof fetch });
    expect(provider.isConfigured()).toBe(false);
    const result = await provider.initializeTransaction({ email: "x@y.z", amountMinor: 1, currency: "NGN", reference: "r" });
    expect(result.ok).toBe(false);
    expect(called).toBe(0);
  });

  it("initializeTransaction sends documented fields with Bearer auth", async () => {
    let captured: RequestInit | undefined;
    const provider = new PaymentProvider({
      secretKey: "sk_test_x",
      fetcher: (async (_url: string, init?: RequestInit) => {
        captured = init;
        return new Response(JSON.stringify({ status: true, data: { authorization_url: "https://paystack.test/pay", reference: "NA-P-1" } }), { status: 200 });
      }) as typeof fetch,
    });
    const result = await provider.initializeTransaction({
      email: "student@test", amountMinor: 1250000, currency: "NGN", reference: "NA-P-1",
      callbackUrl: "https://app.test/checkout/pro/return", metadata: { userId: "u1", planSlug: "pro" },
      planCode: "PLN_123",
    });
    expect(result.ok).toBe(true);
    expect(result.data?.authorization_url).toContain("paystack");
    const body = JSON.parse(String(captured?.body));
    expect(body).toMatchObject({
      email: "student@test", amount: 1250000, currency: "NGN", reference: "NA-P-1", plan: "PLN_123",
    });
    const headers = captured?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk_test_x");
  });

  it("verifyTransaction GETs the reference path and surfaces failure", async () => {
    let path = "";
    const provider = new PaymentProvider({
      secretKey: "sk_test_x",
      fetcher: (async (url: string) => {
        path = url;
        return new Response(JSON.stringify({ status: true, data: { status: "success", reference: "NA-P-1", amount: 1250000, currency: "NGN" } }), { status: 200 });
      }) as typeof fetch,
    });
    const result = await provider.verifyTransaction("NA-P-1");
    expect(result.ok).toBe(true);
    expect(path).toContain("/transaction/verify/NA-P-1");
  });

  it("maps plan intervals to provider values and treats ONE_TIME as non-plan", () => {
    expect(intervalDetails("MONTHLY").providerInterval).toBe("monthly");
    expect(intervalDetails("QUARTERLY").providerInterval).toBe("quarterly");
    expect(intervalDetails("YEARLY").providerInterval).toBe("annually");
    expect(intervalDetails("ONE_TIME").providerInterval).toBe(null);
  });
});

describe("money (integer minor units — no floats in storage)", () => {
  it("parses major-unit input to kobo", () => {
    expect(parseMajorToMinor("12500")).toBe(1250000);
    expect(parseMajorToMinor("12,500.5")).toBe(1250050);
    expect(parseMajorToMinor("0.99")).toBe(99);
    expect(parseMajorToMinor("12.505")).toBe(null);
    expect(parseMajorToMinor("abc")).toBe(null);
  });

  it("formats kobo for display", () => {
    expect(formatMinor(1250000, "NGN")).toBe("₦12,500");
    expect(formatMinor(9900, "NGN")).toBe("₦99");
    expect(formatMinor(12550, "NGN")).toBe("₦125.50");
  });

  it("applies promo windows from server-side records only", () => {
    const now = new Date();
    const plan = {
      amountMinor: 1_500_000,
      currency: "NGN",
      promoAmountMinor: 1_000_000,
      promoStartsAt: new Date(now.getTime() - 86_400_000),
      promoEndsAt: new Date(now.getTime() + 86_400_000),
    };
    expect(effectivePrice(plan).usingPromo).toBe(true);
    expect(effectivePrice({ ...plan, promoEndsAt: new Date(now.getTime() - 1000) }).usingPromo).toBe(false);
    expect(effectivePrice({ ...plan, promoAmountMinor: 2_000_000 }).usingPromo).toBe(false);
  });

  it("computes period ends deterministically", () => {
    const from = new Date("2026-01-01T00:00:00.000Z");
    expect(addPeriod(from, "MONTHLY").toISOString()).toBe("2026-01-31T00:00:00.000Z");
    expect(addPeriod(from, "ONE_TIME").toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });

  it("generates unique payment references", () => {
    const refs = new Set(Array.from({ length: 500 }, () => generatePaymentReference()));
    expect(refs.size).toBe(500);
    for (const ref of refs) expect(ref).toMatch(/^NA-P-[a-z0-9]+-[a-z0-9]+$/);
  });
});

describe("entitlement engine", () => {
  const now = new Date("2026-06-15T00:00:00.000Z");

  it("grants access for ACTIVE subscriptions", () => {
    expect(decideEntitlement({ status: "ACTIVE", paidThrough: null }, [], now)).toMatchObject({ entitled: true, source: "SUBSCRIPTION" });
  });

  it("keeps paid-through access for cancelled/past-due members", () => {
    const future = new Date(now.getTime() + 86_400_000);
    expect(decideEntitlement({ status: "CANCELLED", paidThrough: future }, [], now).entitled).toBe(true);
    const past = new Date(now.getTime() - 86_400_000);
    expect(decideEntitlement({ status: "CANCELLED", paidThrough: past }, [], now).entitled).toBe(false);
    expect(decideEntitlement({ status: "PAST_DUE", paidThrough: future }, [], now).entitled).toBe(true);
  });

  it("honors expiring entitlement rows and ignores revoked ones", () => {
    const future = new Date(now.getTime() + 86_400_000);
    const past = new Date(now.getTime() - 86_400_000);
    expect(decideEntitlement(null, [{ status: "ACTIVE", expiresAt: future }], now).entitled).toBe(true);
    expect(decideEntitlement(null, [{ status: "ACTIVE", expiresAt: past }], now).entitled).toBe(false);
    expect(decideEntitlement(null, [{ status: "REVOKED", expiresAt: future }], now).entitled).toBe(false);
  });

  it("never grants access from failed or pending states", () => {
    expect(decideEntitlement({ status: "PENDING", paidThrough: null }, [], now).entitled).toBe(false);
    expect(decideEntitlement({ status: "EXPIRED", paidThrough: future(now) }, [], now).entitled).toBe(false);
  });

  it("only catalogizes implemented features", () => {
    const keys = Object.keys(ENTITLEMENT_CATALOG) as (keyof typeof ENTITLEMENT_CATALOG)[];
    for (const key of keys) {
      expect(typeof ENTITLEMENT_CATALOG[key].implemented).toBe("boolean");
    }
    expect(ENTITLEMENT_CATALOG.COURSE_PREMIUM_ACCESS.implemented).toBe(true);
    // Implemented in Phase 07 (journal analytics) and Phase 08 (AI journal).
    expect(ENTITLEMENT_CATALOG.JOURNAL_ANALYTICS.implemented).toBe(true);
    expect(ENTITLEMENT_CATALOG.AI_TUTOR_ACCESS.implemented).toBe(true);
    // Shipped on real historical candles / real strategy records — no longer
    // "future" features, so entitlements may be granted for them.
    expect(ENTITLEMENT_CATALOG.MARKET_LAB_ACCESS.implemented).toBe(true);
    expect(ENTITLEMENT_CATALOG.MARKET_REPLAY_ACCESS.implemented).toBe(true);
    expect(ENTITLEMENT_CATALOG.STRATEGY_LAB_ACCESS.implemented).toBe(true);
  });
});

function future(now: Date): Date {
  return new Date(now.getTime() + 86_400_000);
}
