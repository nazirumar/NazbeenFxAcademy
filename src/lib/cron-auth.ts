import { timingSafeEqual } from "node:crypto";

/**
 * Bearer-token check for scheduled job endpoints (cron-job.org, Vercel Cron,
 * Windows Task Scheduler, k8s CronJob).
 *
 * Kept apart from the job implementations so it is pure and unit-testable.
 * Comparison is constant-time; an unset secret refuses every request rather
 * than accepting an empty bearer token.
 */

export function readBearerToken(header: string | null): string {
  return header?.replace(/^Bearer\s+/i, "").trim() ?? "";
}

export function isAuthorizedCronRequest(header: string | null, secret: string | null): boolean {
  if (!secret) return false;
  const provided = readBearerToken(header);
  if (!provided) return false;
  const expected = Buffer.from(secret, "utf8");
  const actual = Buffer.from(provided, "utf8");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}
