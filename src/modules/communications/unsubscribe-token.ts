import { createHmac, timingSafeEqual } from "crypto";

/**
 * Stateless signed unsubscribe token (Phase 20).
 *
 * Scoped to a user + optional email categories + expiry, signed with the
 * server-only AUTH_SECRET. Never exposes a raw database id without a valid
 * signature; only optional marketing/newsletter categories can be opted out.
 */

export const UNSUBSCRIBE_CATEGORIES = ["educational", "promotional", "all"] as const;

export type UnsubscribeCategory = (typeof UNSUBSCRIBE_CATEGORIES)[number];

export interface UnsubscribePayload {
  userId: string;
  categories: UnsubscribeCategory[];
  exp: number;
}

function sign(encoded: string, secret: string): string {
  return createHmac("sha256", secret).update(encoded).digest("base64url");
}

export function createUnsubscribeToken(
  payload: UnsubscribePayload,
  secret: string,
): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${encoded}.${sign(encoded, secret)}`;
}

export function verifyUnsubscribeToken(
  token: string,
  secret: string,
  now: number = Date.now(),
): UnsubscribePayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!encoded || !signature) return null;
  const expected = sign(encoded, secret);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed || typeof parsed !== "object") return null;
    const { userId, categories, exp } = parsed as Record<string, unknown>;
    if (typeof userId !== "string" || !userId || typeof exp !== "number" || exp < now) return null;
    if (!Array.isArray(categories) || !categories.every((c) => UNSUBSCRIBE_CATEGORIES.includes(c as UnsubscribeCategory))) return null;
    return { userId, categories: categories as UnsubscribeCategory[], exp };
  } catch {
    return null;
  }
}
