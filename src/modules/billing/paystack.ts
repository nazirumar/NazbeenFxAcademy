import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Payment provider abstraction — Paystack is the first implementation.
 * All calls are server-side; the secret key never reaches the browser.
 * `fetcher` is injectable so tests can mock provider responses (no live
 * transactions are used in tests).
 */

const PAYSTACK_BASE = "https://api.paystack.co";

export type Fetcher = typeof fetch;

export interface ProviderConfig {
  secretKey: string | null;
  baseUrl?: string;
  fetcher?: Fetcher;
}

export interface ProviderResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    // Compare against a dummy of the same length to keep timing uniform.
    timingSafeEqual(bufA, Buffer.alloc(bufA.length));
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * Pure webhook signature verification (unit-tested): HMAC-SHA512 hex of the
 * RAW request body keyed with the secret key, compared timing-safely against
 * the x-paystack-signature header.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secretKey: string,
): boolean {
  if (!signatureHeader) return false;
  const expected = createHmac("sha512", secretKey).update(rawBody).digest("hex");
  return safeEqual(signatureHeader, expected);
}

export interface InitializeInput {
  email: string;
  amountMinor: number;
  currency: string;
  reference: string;
  callbackUrl?: string;
  metadata?: Record<string, string | number>;
  planCode?: string;
}

export interface InitializeOutput {
  authorization_url: string;
  access_code?: string;
  reference: string;
}

export interface VerifyOutput {
  status: string;
  reference: string;
  amount: number;
  currency: string;
  fees?: number;
  channel?: string;
  gateway_response?: string;
  paid_at?: string;
  transaction_id?: string | number;
  authorization?: { last4?: string; card_type?: string; bank?: string; reusable?: boolean };
  customer?: { email?: string };
  metadata?: Record<string, unknown> | null;
  plan_object?: { code?: string; interval?: string } | null;
}

export class PaymentProvider {
  private secretKey: string | null;
  private baseUrl: string;
  private fetcher: Fetcher;

  constructor(config?: ProviderConfig) {
    this.secretKey = config?.secretKey ?? process.env.PAYSTACK_SECRET_KEY ?? null;
    this.baseUrl = config?.baseUrl ?? PAYSTACK_BASE;
    this.fetcher = config?.fetcher ?? fetch;
  }

  isConfigured(): boolean {
    return this.secretKey !== null && this.secretKey.length > 10;
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<ProviderResult<T>> {
    if (!this.secretKey) {
      return { ok: false, status: 0, error: "Payment provider not configured" };
    }
    try {
      const response = await this.fetcher(`${this.baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          "Content-Type": "application/json",
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const payload = (await response.json().catch(() => null)) as
        | { status?: boolean; message?: string; data?: T }
        | null;
      if (!response.ok || !payload?.status) {
        return {
          ok: false,
          status: response.status,
          error: payload?.message ?? `Provider request failed (${response.status})`,
        };
      }
      return { ok: true, status: response.status, data: payload.data };
    } catch (error) {
      return { ok: false, status: 0, error: error instanceof Error ? error.message : "Provider request error" };
    }
  }

  /** POST /transaction/initialize — documented fields only. */
  initializeTransaction(input: InitializeInput): Promise<ProviderResult<InitializeOutput>> {
    return this.request<InitializeOutput>("POST", "/transaction/initialize", {
      email: input.email,
      amount: input.amountMinor,
      currency: input.currency,
      reference: input.reference,
      ...(input.callbackUrl ? { callback_url: input.callbackUrl } : {}),
      ...(input.metadata ? { metadata: input.metadata } : {}),
      ...(input.planCode ? { plan: input.planCode } : {}),
    });
  }

  /** GET /transaction/verify/:reference */
  verifyTransaction(reference: string): Promise<ProviderResult<VerifyOutput>> {
    return this.request<VerifyOutput>("GET", `/transaction/verify/${encodeURIComponent(reference)}`);
  }

  /** POST /plan — recurring plans only (interval is the provider's enum). */
  createPlan(input: {
    name: string;
    amountMinor: number;
    currency: string;
    interval: string;
  }): Promise<ProviderResult<{ plan_code?: string; id?: number }>> {
    return this.request("POST", "/plan", {
      name: input.name,
      amount: input.amountMinor,
      currency: input.currency,
      interval: input.interval,
    });
  }

  /** POST /subscription/disable — code + customer email token. */
  disableSubscription(code: string, token: string): Promise<ProviderResult<unknown>> {
    return this.request("POST", "/subscription/disable", { code, token });
  }

  /** POST /subscription/enable */
  enableSubscription(code: string, token: string): Promise<ProviderResult<unknown>> {
    return this.request("POST", "/subscription/enable", { code, token });
  }

  /** POST /refund — transaction id (not reference) + optional amount. */
  createRefund(input: {
    transactionId: string | number;
    amountMinor?: number;
    note?: string;
  }): Promise<ProviderResult<{ id?: number; status?: string }>> {
    return this.request("POST", "/refund", {
      transaction: input.transactionId,
      ...(input.amountMinor !== undefined ? { amount: input.amountMinor } : {}),
      ...(input.note ? { merchant_note: input.note } : {}),
    });
  }
}
