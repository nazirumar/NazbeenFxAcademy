import "server-only";
import { CRON_JOBS, type CronJobName } from "@/config/cron-jobs";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { runSubscriptionMaintenance } from "@/modules/billing/maintenance";
import { runWeeklyDigests } from "@/modules/dashboard/digest";
import { runDueReminders } from "@/modules/live/reminders";
import { runRetentionSweep } from "@/lib/retention";
import { runCommunicationJobs } from "@/modules/communications/announcements";

/**
 * Scheduled job dispatcher.
 *
 * The app never schedules itself. An external scheduler (cron-job.org by
 * default) calls `/api/cron/<job>` with `Authorization: Bearer CRON_SECRET`;
 * each job is idempotent so retries and overlapping runs cannot duplicate
 * notifications or email. Every run is written to the audit log, which is what
 * the admin health view reads to show "last run" — there is no in-memory
 * scheduler state to drift out of sync with reality.
 *
 * A failed job is recorded as a FAILURE audit entry and reported to the
 * scheduler with a 5xx status, so cron-job.org's own failure notifications
 * work as well. Errors never crash the process.
 */

const log = logger.child("cron");
export const CRON_AUDIT_ACTION = "cron.job_completed";
export const CRON_ACTOR_ID = "system:cron";

export interface CronRunSummary {
  job: CronJobName;
  ok: boolean;
  durationMs: number;
  /** Numeric counters from the job (rows processed, sent, skipped, …). */
  result: Record<string, number>;
  /** Present only when `ok` is false. */
  error?: string;
}

async function execute(name: CronJobName): Promise<Record<string, number>> {
  switch (name) {
    case "live-reminders": {
      const outcome = await runDueReminders(new Date(), 200);
      return {
        processed: outcome.processed,
        sent: outcome.sent,
        failed: outcome.failed,
        skipped: outcome.skipped,
      };
    }
    case "subscriptions": {
      const outcome = await runSubscriptionMaintenance(new Date());
      return {
        expired: outcome.expired,
        reminders: outcome.reminders,
        emailed: outcome.emailed,
        skipped: outcome.skipped,
        giftsExpired: outcome.giftsExpired,
      };
    }
    case "weekly-digest": {
      const outcome = await runWeeklyDigests(new Date());
      return {
        activeMembers: outcome.activeMembers,
        created: outcome.created,
        emailed: outcome.emailed,
        alreadySent: outcome.alreadySent,
      };
    }
    case "retention": {
      const outcome = await runRetentionSweep(new Date());
      return {
        reviewedSecurityEvents: outcome.reviewedSecurityEvents,
        expiredRateLimitBuckets: outcome.expiredRateLimitBuckets,
      };
    }
    case "communications": {
      const outcome = await runCommunicationJobs(new Date());
      return {
        published: outcome.published,
        sent: outcome.sent,
        skipped: outcome.skipped,
        failed: outcome.failed,
      };
    }
  }
}

export async function runCronJob(name: CronJobName): Promise<CronRunSummary> {
  const startedAt = Date.now();
  try {
    const result = await execute(name);
    const durationMs = Date.now() - startedAt;
    await writeAudit({
      actorId: CRON_ACTOR_ID,
      actorEmail: null,
      action: CRON_AUDIT_ACTION,
      targetType: "cronJob",
      targetId: name,
      outcome: "SUCCESS",
      metadata: { durationMs, ...result },
    });
    log.info("cron job completed", { job: name, durationMs, ...result });
    return { job: name, ok: true, durationMs, result };
  } catch (error) {
    const durationMs = Date.now() - startedAt;
    const message = error instanceof Error ? error.message : String(error);
    await writeAudit({
      actorId: CRON_ACTOR_ID,
      actorEmail: null,
      action: CRON_AUDIT_ACTION,
      targetType: "cronJob",
      targetId: name,
      outcome: "FAILURE",
      metadata: { durationMs },
      reason: message.slice(0, 300),
    });
    log.error("cron job failed", { job: name, durationMs, error: message });
    return { job: name, ok: false, durationMs, result: {}, error: message };
  }
}

export interface CronJobStatus {
  name: CronJobName;
  cadence: string;
  path: string;
  lastRunAt: Date | null;
  lastOk: boolean | null;
  lastSummary: string | null;
}

function summarise(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const parts = Object.entries(metadata as Record<string, unknown>)
    .filter(([key, value]) => key !== "durationMs" && typeof value === "number")
    .map(([key, value]) => `${key} ${value}`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** Latest recorded run per job. Never throws — the health page stays usable. */
export async function getCronStatuses(): Promise<CronJobStatus[]> {
  const names = CRON_JOBS.map((job) => job.name);
  const rows = await db.auditLog
    .findMany({
      where: { action: CRON_AUDIT_ACTION, targetId: { in: names } },
      orderBy: { createdAt: "desc" },
      take: 40,
      select: { targetId: true, outcome: true, createdAt: true, metadata: true },
    })
    .catch(() => []);

  const latest = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    if (row.targetId && !latest.has(row.targetId)) latest.set(row.targetId, row);
  }

  return CRON_JOBS.map((job) => {
    const row = latest.get(job.name);
    return {
      name: job.name,
      cadence: job.cadence,
      path: job.path,
      lastRunAt: row?.createdAt ?? null,
      lastOk: row ? row.outcome === "SUCCESS" : null,
      lastSummary:
        row?.outcome === "SUCCESS"
          ? summarise(row.metadata)
          : row
            ? "Failed — see audit log"
            : null,
    };
  });
}
