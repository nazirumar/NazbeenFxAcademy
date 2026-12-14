import "server-only";
import { db } from "@/lib/db";

/**
 * Application data retention.
 *
 * Backups are covered by docs/backup-strategy.md; this module covers the
 * *online* tables that grow without bound. It deliberately keeps destructive
 * scope small and reviewable:
 *
 *  - Reviewed security events older than 180 days are deleted. Unreviewed
 *    events are never removed automatically — an admin still has to look at
 *    them.
 *  - Expired rate-limit counters are deleted. (The limiter also sweeps them
 *    opportunistically; this job makes it deterministic.)
 *
 * Evidence and money records (audit log, payments, journal, certificates) are
 * NOT pruned here. Changing those needs an explicit product/legal decision.
 */

export const SECURITY_EVENT_RETENTION_DAYS = 180;

/** Cutoff used for reviewed security events. Pure so it is easy to test. */
export function retentionCutoff(
  now: Date = new Date(),
  days: number = SECURITY_EVENT_RETENTION_DAYS,
): Date {
  return new Date(now.getTime() - days * 86_400_000);
}

export interface RetentionSummary {
  reviewedSecurityEvents: number;
  expiredRateLimitBuckets: number;
  cutoff: string;
}

export async function runRetentionSweep(now: Date = new Date()): Promise<RetentionSummary> {
  const cutoff = retentionCutoff(now);
  const [events, buckets] = await Promise.all([
    db.securityEvent.deleteMany({
      where: { reviewed: true, createdAt: { lt: cutoff } },
    }),
    db.rateLimitBucket.deleteMany({ where: { expiresAt: { lt: now } } }),
  ]);
  return {
    reviewedSecurityEvents: events.count,
    expiredRateLimitBuckets: buckets.count,
    cutoff: cutoff.toISOString(),
  };
}
