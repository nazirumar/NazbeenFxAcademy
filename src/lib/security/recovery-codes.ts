/**
 * Recovery codes for accounts that lose their authenticator app.
 *
 * Codes are high-entropy (3 groups of 5 characters from a 32-symbol alphabet,
 * ~75 bits) and therefore only ever stored as an HMAC-SHA256 digest keyed with
 * the server secret: a database dump alone cannot be replayed, and the key
 * never leaves the server. Display formatting is presentation only — storage
 * and comparison use the normalized form.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** Unambiguous alphabet: no I, O, 0 or 1. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ234567";
const GROUPS = 3;
const GROUP_SIZE = 5;
export const RECOVERY_CODE_COUNT = 10;
const NORMALIZED_LENGTH = GROUPS * GROUP_SIZE;

export function generateRecoveryCode(): string {
  const bytes = randomBytes(NORMALIZED_LENGTH);
  const characters = [...bytes].map((byte) => ALPHABET[byte % ALPHABET.length] ?? "A");
  return Array.from({ length: GROUPS }, (_, group) =>
    characters.slice(group * GROUP_SIZE, group * GROUP_SIZE + GROUP_SIZE).join(""),
  ).join("-");
}

export function generateRecoveryCodes(count: number = RECOVERY_CODE_COUNT): string[] {
  return Array.from({ length: count }, () => generateRecoveryCode());
}

export function normalizeRecoveryCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, NORMALIZED_LENGTH);
}

export function hashRecoveryCode(code: string, pepper: string): string {
  return createHmac("sha256", pepper).update(normalizeRecoveryCode(code)).digest("hex");
}

/** Constant-time comparison of two hex digests. */
export function recoveryHashesMatch(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}
