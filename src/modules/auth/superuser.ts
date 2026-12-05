import "server-only";
import { env } from "@/lib/env";

/**
 * Immutable owner accounts.
 *
 * These emails are ALWAYS treated as SUPER_ADMIN, regardless of the role stored
 * in the database. The primary owner is baked in so a fresh database, an
 * accidental demotion or a compromised admin session cannot lock the owner out
 * of the platform. Extra owners can be configured with `SUPERUSER_EMAILS`
 * (comma-separated).
 *
 * Callers must require the account to be email-verified (see `getCurrentUser`
 * and the JWT callback): a newly registered, unverified row can never claim an
 * owner address just by typing it at sign-up.
 */
const DEFAULT_SUPERUSER_EMAILS = ["nazirumar888@gmail.com"] as const;

const configuredSuperuserEmails = (env.SUPERUSER_EMAILS ?? "")
  .split(",")
  .map((value) => value.trim().toLowerCase())
  .filter(Boolean);

export const superuserEmails: ReadonlySet<string> = new Set([
  ...DEFAULT_SUPERUSER_EMAILS,
  ...configuredSuperuserEmails,
]);

export function isSuperuserEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return superuserEmails.has(email.trim().toLowerCase());
}
