import "server-only";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { Prisma } from "@prisma/client";

/**
 * Audit log writer for privileged and security-relevant actions.
 *
 * `actorId` is stored without a foreign key so entries survive account
 * deletion (GDPR); the email is snapshotted for readability. Audit writes
 * never throw into the caller — a failed audit entry is logged, but it must
 * not roll back the action it observed.
 */

const log = logger.child("audit");

export interface AuditEntry {
  actorId: string;
  actorEmail?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  targetEmail?: string | null;
  metadata?: Prisma.InputJsonValue;
  /** Phase 14 — outcome (default SUCCESS), free-text reason, correlation id. */
  outcome?: "SUCCESS" | "FAILURE" | "DENIED";
  reason?: string;
  correlationId?: string;
}

export async function writeAudit(entry: AuditEntry): Promise<{ id: string } | null> {
  try {
    const created = await db.auditLog.create({
      data: {
        actorId: entry.actorId,
        actorEmail: entry.actorEmail ?? null,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        targetEmail: entry.targetEmail ?? null,
        metadata: entry.metadata,
        outcome: entry.outcome ?? "SUCCESS",
        reason: entry.reason ?? null,
        correlationId: entry.correlationId ?? null,
      },
      select: { id: true },
    });
    return created;
  } catch (error) {
    log.error("failed to write audit entry", { action: entry.action, error: String(error) });
    return null;
  }
}
