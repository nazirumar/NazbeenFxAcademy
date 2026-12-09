/**
 * RFC 6238 TOTP (HMAC-SHA1, 30-second period, 6 digits) plus the base32 codec
 * it needs. Pure functions only — no environment access, no I/O — so the
 * vectors are unit-testable and the same implementation runs in server actions
 * and scripts.
 *
 * Secrets are generated from `node:crypto` randomness (160 bits, the RFC 4226
 * recommendation) and rendered as base32 for authenticator apps.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const BASE32_LOOKUP = new Map<string, number>(
  [...BASE32_ALPHABET].map((character, index) => [character, index]),
);

export const TOTP_DIGITS = 6;
export const TOTP_PERIOD_SECONDS = 30;
export const TOTP_SECRET_BYTES = 20;
/** Accept the previous/next window so clock drift does not lock people out. */
export const TOTP_WINDOW = 1;

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(input: string): Buffer {
  const normalized = input.toUpperCase().replace(/[\s-]/g, "").replace(/=+$/, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const character of normalized) {
    const index = BASE32_LOOKUP.get(character);
    if (index === undefined) throw new Error("Invalid base32 character");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(bytes: number = TOTP_SECRET_BYTES): string {
  return base32Encode(randomBytes(bytes));
}

/** Time-step counter for a given moment (defaults to now). */
export function totpStep(nowMs: number = Date.now()): number {
  return Math.floor(nowMs / 1000 / TOTP_PERIOD_SECONDS);
}

/** HOTP value for an explicit counter (RFC 4226). */
export function hotpCode(secret: Buffer, counter: number, digits = TOTP_DIGITS): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", secret).update(message).digest();
  const offset = (digest[digest.length - 1] ?? 0) & 0x0f;
  const binary =
    (((digest[offset] ?? 0) & 0x7f) << 24) |
    ((digest[offset + 1] ?? 0) << 16) |
    ((digest[offset + 2] ?? 0) << 8) |
    (digest[offset + 3] ?? 0);
  return String(binary % 10 ** digits).padStart(digits, "0");
}

export function totpCode(secretBase32: string, nowMs: number = Date.now()): string {
  return hotpCode(base32Decode(secretBase32), totpStep(nowMs));
}

export function normalizeOtpCode(input: string): string {
  return input.replace(/[\s-]/g, "");
}

export interface TotpVerifyResult {
  ok: boolean;
  /** The accepted time-step, for replay protection. */
  step?: number;
}

/**
 * Verifies a 6-digit code against the current window (±1 step).
 *
 * `minStep` is the last step this account already used: codes from that step or
 * earlier are rejected, so a captured code cannot be reused inside its window.
 */
export function verifyTotpCode(
  secretBase32: string,
  code: string,
  options: { nowMs?: number; window?: number; minStep?: number | null } = {},
): TotpVerifyResult {
  const normalized = normalizeOtpCode(code);
  if (!/^\d{6}$/.test(normalized)) return { ok: false };

  const { nowMs = Date.now(), window = TOTP_WINDOW, minStep = null } = options;
  const secret = base32Decode(secretBase32);
  const current = totpStep(nowMs);

  // Check the current step first, then neighbours, and only accept steps that
  // have not already been consumed.
  const candidates: number[] = [current];
  for (let offset = 1; offset <= window; offset += 1) {
    candidates.push(current - offset, current + offset);
  }

  const provided = Buffer.from(normalized, "utf8");
  for (const step of candidates) {
    if (minStep !== null && step <= minStep) continue;
    const expected = Buffer.from(hotpCode(secret, step), "utf8");
    if (provided.length === expected.length && timingSafeEqual(provided, expected)) {
      return { ok: true, step };
    }
  }
  return { ok: false };
}

/** `otpauth://` URI for authenticator apps (manual entry or QR payload). */
export function totpUri(args: {
  secret: string;
  accountName: string;
  issuer: string;
  digits?: number;
  period?: number;
}): string {
  const issuer = args.issuer.trim();
  // Google Authenticator's Key URI spec: percent-encode issuer and account
  // separately, then join with a literal colon.
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(args.accountName.trim())}`;
  const params = new URLSearchParams({
    secret: args.secret,
    issuer,
    algorithm: "SHA1",
    digits: String(args.digits ?? TOTP_DIGITS),
    period: String(args.period ?? TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}
