import { createHash, randomInt } from "node:crypto";

/**
 * Session check-in codes (Phase 11). A 6-digit code is generated per session
 * and shown to assigned instructors during the live window; students type it
 * to self check-in. The DB stores only the SHA-256 hash.
 */

export function generateCheckinCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashCheckinCode(code: string): string {
  return createHash("sha256").update(code.trim(), "utf8").digest("hex");
}
