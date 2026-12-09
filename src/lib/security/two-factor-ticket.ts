/**
 * Signed, expiring ticket that binds a pending two-factor challenge to the
 * browser that started it (stored in an HttpOnly cookie).
 *
 * The signature is an HMAC over the challenge id, user id and expiry, so the
 * cookie alone cannot be edited to point at another account. The challenge row
 * is still authoritative: single-use state (`verifiedAt`/`sessionIssuedAt`)
 * lives in the database, not in the cookie.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export interface TwoFactorTicketPayload {
  challengeId: string;
  userId: string;
  /** Unix epoch milliseconds. */
  expiresAt: number;
}

function sign(secret: string, data: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export function signTwoFactorTicket(payload: TwoFactorTicketPayload, secret: string): string {
  const data = `${payload.challengeId}.${payload.userId}.${payload.expiresAt}`;
  return `${data}.${sign(secret, data)}`;
}

export function verifyTwoFactorTicket(
  value: string,
  secret: string,
  nowMs: number = Date.now(),
): TwoFactorTicketPayload | null {
  const parts = value.split(".");
  if (parts.length !== 4) return null;
  const [challengeId, userId, expiresRaw, signature] = parts;
  if (!challengeId || !userId || !expiresRaw || !signature) return null;

  const expiresAt = Number(expiresRaw);
  if (!Number.isFinite(expiresAt) || expiresAt <= nowMs) return null;

  const expected = sign(secret, `${challengeId}.${userId}.${expiresRaw}`);
  if (expected.length !== signature.length) return null;
  if (!timingSafeEqual(Buffer.from(expected, "utf8"), Buffer.from(signature, "utf8"))) {
    return null;
  }
  return { challengeId, userId, expiresAt };
}
