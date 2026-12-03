import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Secure single-use tokens for password reset and email verification.
 *
 * The raw token is shown once (in the emailed link — or, when no email
 * provider is configured, in the development fallback) and is NEVER stored:
 * only its SHA-256 hash is persisted, so a database leak cannot be replayed.
 * Lookup happens by hash; `timingSafeEqual` keeps hash comparison
 * constant-time.
 */

export interface GeneratedToken {
  /** Opaque value to embed in the one-time link. Never store this. */
  token: string;
  /** SHA-256 hex digest of the token — this is what gets persisted. */
  tokenHash: string;
}

export function generateToken(bytes = 32): GeneratedToken {
  const token = randomBytes(bytes).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Constant-time comparison of two hex digests. */
export function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

export const TOKEN_TTL_SECONDS = {
  /** Password reset links live for 30 minutes. */
  passwordReset: 30 * 60,
  /** Email verification / email-change links live for 24 hours. */
  emailVerification: 24 * 60 * 60,
} as const;
