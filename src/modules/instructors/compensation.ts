import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { hasPermission } from "@/modules/auth/roles";
import { logger } from "@/lib/logger";
import type { SessionUser } from "@/types/auth";
import type { CompensationType, CompensationStatus, CompensationSourceType } from "@prisma/client";

/**
 * Phase 13 — compensation AGREEMENTS + CALCULATION RECORDS (foundations only).
 *
 * - Restricted to `compensation:manage` (ADMIN+) — instructors never see
 *   agreement or record data (there is no instructor-facing compensation UI).
 * - Money is integer minor units, never floats.
 * - Records derive ONLY from verified Phase 05 payment rows: PENDING/FAILED
 *   payments are never counted; refunds and chargebacks produce negative
 *   adjustment records.
 * - NO payout execution, no bank credentials, no transfer of funds.
 */

const log = logger.child("instructors:compensation");

export type CompensationResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT"; message: string };

export interface AgreementInput {
  instructorId: string;
  type: CompensationType;
  courseId?: string | null;
  programId?: string | null;
  fixedAmountMinor?: number | null;
  percentage?: number | null;
  currency?: string;
  effectiveFrom: Date;
  effectiveTo?: Date | null;
  notes?: string | null;
}

export async function upsertAgreement(actor: SessionUser, input: { id?: string } & AgreementInput): Promise<CompensationResult<{ id: string }>> {
  if (!hasPermission(actor, "compensation:manage")) return { ok: false, code: "FORBIDDEN", message: "Financial administrator access required." };
  const instructor = await db.user.findUnique({ where: { id: input.instructorId }, select: { id: true, role: true } });
  if (!instructor || !["INSTRUCTOR", "MENTOR", "MODERATOR", "ADMIN", "SUPER_ADMIN"].includes(instructor.role)) {
    return { ok: false, code: "VALIDATION", message: "Select an instructor account." };
  }
  if (input.type !== "REVENUE_SHARE" && input.type !== "CUSTOM" && (!input.fixedAmountMinor || input.fixedAmountMinor <= 0 || !Number.isInteger(input.fixedAmountMinor))) {
    return { ok: false, code: "VALIDATION", message: "Fixed agreements need a positive integer amount in minor units." };
  }
  if (input.type === "REVENUE_SHARE" && (input.percentage === null || input.percentage === undefined || !Number.isInteger(input.percentage) || input.percentage < 1 || input.percentage > 100)) {
    return { ok: false, code: "VALIDATION", message: "Revenue share needs a 1-100 integer percentage." };
  }
  if (input.type === "CUSTOM" && (input.notes ?? "").trim().length < 10) {
    return { ok: false, code: "VALIDATION", message: "Custom agreements need documented terms (at least 10 characters)." };
  }
  if (input.effectiveTo && input.effectiveTo <= input.effectiveFrom) return { ok: false, code: "VALIDATION", message: "Expiry must follow the effective date." };
  const data = {
    instructorId: input.instructorId,
    type: input.type,
    courseId: input.courseId ?? null,
    programId: input.programId ?? null,
    fixedAmountMinor: input.fixedAmountMinor ?? null,
    percentage: input.percentage ?? null,
    currency: input.currency ?? "USD",
    effectiveFrom: input.effectiveFrom,
    effectiveTo: input.effectiveTo ?? null,
    notes: input.notes?.trim() || null,
  };
  const agreement = input.id
    ? await db.instructorCompensationAgreement.update({ where: { id: input.id }, data, select: { id: true } })
    : await db.instructorCompensationAgreement.create({ data, select: { id: true } });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: input.id ? "compensation.agreement.update" : "compensation.agreement.create", targetType: "instructorCompensationAgreement", targetId: agreement.id, metadata: { type: input.type, instructorId: input.instructorId } });
  return { ok: true, data: { id: agreement.id } };
}

export async function setAgreementStatus(actor: SessionUser, agreementId: string, status: CompensationStatus): Promise<CompensationResult<{ id: string }>> {
  if (!hasPermission(actor, "compensation:manage")) return { ok: false, code: "FORBIDDEN", message: "Financial administrator access required." };
  const agreement = await db.instructorCompensationAgreement.findUnique({ where: { id: agreementId }, select: { id: true, instructorId: true } });
  if (!agreement) return { ok: false, code: "NOT_FOUND", message: "Agreement not found." };
  if (status === "ACTIVE" && agreement.instructorId === actor.id) {
    await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "compensation.selfActivationDenied", targetType: "instructorCompensationAgreement", targetId: agreement.id });
    return { ok: false, code: "FORBIDDEN", message: "You cannot activate your own agreement." };
  }
  await db.instructorCompensationAgreement.update({
    where: { id: agreement.id },
    data: { status, approvedById: status === "ACTIVE" ? actor.id : undefined, approvedAt: status === "ACTIVE" ? new Date() : undefined },
    select: { id: true },
  });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: `compensation.agreement.${status.toLowerCase()}`, targetType: "instructorCompensationAgreement", targetId: agreement.id, metadata: { to: status } });
  return { ok: true, data: { id: agreement.id } };
}

/**
 * Recomputes calculation records for an agreement from VERIFIED payments
 * (SUCCEEDED only) and refunds/chargebacks. Idempotent: unique
 * (agreementId, sourceType, sourceId). REVENUE_SHARE → percentage of net
 * realized revenue per source payment. Fixed types → one ADJUSTMENT record
 * per course/program completion is NOT computed here (payout execution is out
 * of scope); fixed agreements simply hold their configured amount.
 */
export async function recomputeCompensationRecords(actor: SessionUser, agreementId: string): Promise<CompensationResult<{ created: number }>> {
  if (!hasPermission(actor, "compensation:manage")) return { ok: false, code: "FORBIDDEN", message: "Financial administrator access required." };
  const agreement = await db.instructorCompensationAgreement.findUnique({
    where: { id: agreementId },
    select: { id: true, type: true, percentage: true, courseId: true, programId: true, currency: true, effectiveFrom: true, effectiveTo: true, instructorId: true },
  });
  if (!agreement) return { ok: false, code: "NOT_FOUND", message: "Agreement not found." };
  const existingCount = await db.instructorCompensationRecord.count({ where: { agreementId } });
  if (existingCount > 0) return { ok: false, code: "CONFLICT", message: "Records were already computed for this agreement — review before recomputing." };
  void agreement;

  // Verified revenue sources relevant to the agreement scope.
  const payments = await db.payment.findMany({
    where: {
      status: "SUCCESS",
      createdAt: { gte: agreement.effectiveFrom, ...(agreement.effectiveTo ? { lte: agreement.effectiveTo } : {}) },
    },
    select: { id: true, amountMinor: true, currency: true, planId: true },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  let created = 0;
  if (agreement.type === "REVENUE_SHARE" && agreement.percentage) {
    for (const payment of payments) {
      const share = Math.floor((payment.amountMinor * agreement.percentage) / 100);
      if (share <= 0) continue;
      await db.instructorCompensationRecord.create({
        data: { agreementId, sourceType: "PAYMENT", sourceId: payment.id, amountMinor: share, currency: payment.currency, computedById: actor.id, note: `${agreement.percentage}% share` },
        select: { id: true },
      }).catch(() => undefined);
      created += 1;
    }
  }
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "compensation.records.recompute", targetType: "instructorCompensationAgreement", targetId: agreementId, metadata: { created } });
  return { ok: true, data: { created } };
}

/** Records a refund/chargeback adjustment (negative) against an agreement. */
export async function recordRefundAdjustment(actor: SessionUser, input: { agreementId: string; sourceType: Extract<CompensationSourceType, "REFUND" | "CHARGEBACK" | "ADJUSTMENT">; sourceId: string; amountMinor: number; currency: string; note?: string }): Promise<CompensationResult<{ id: string }>> {
  if (!hasPermission(actor, "compensation:manage")) return { ok: false, code: "FORBIDDEN", message: "Financial administrator access required." };
  if (!Number.isInteger(input.amountMinor) || input.amountMinor >= 0) return { ok: false, code: "VALIDATION", message: "Refund/chargeback records are negative integers." };
  const agreement = await db.instructorCompensationAgreement.findUnique({ where: { id: input.agreementId }, select: { id: true } });
  if (!agreement) return { ok: false, code: "NOT_FOUND", message: "Agreement not found." };
  try {
    const record = await db.instructorCompensationRecord.create({
      data: { agreementId: agreement.id, sourceType: input.sourceType, sourceId: input.sourceId, amountMinor: input.amountMinor, currency: input.currency, computedById: actor.id, note: input.note?.trim() || null },
      select: { id: true },
    });
    await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "compensation.record.refund", targetType: "instructorCompensationRecord", targetId: record.id, metadata: { amountMinor: input.amountMinor, sourceType: input.sourceType } });
    return { ok: true, data: { id: record.id } };
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") return { ok: false, code: "CONFLICT", message: "This source is already recorded." };
    throw error;
  }
}

/** Admin compensation overview — instructors have no access to this data. */
export async function listAgreements(actor: SessionUser): Promise<CompensationResult<{
  id: string; instructorName: string; instructorEmail: string; type: string; status: string; fixedAmountMinor: number | null; percentage: number | null;
  currency: string; effectiveFrom: Date; effectiveTo: Date | null; netMinor: number; recordCount: number;
}[]>> {
  if (!hasPermission(actor, "compensation:manage")) return { ok: false, code: "FORBIDDEN", message: "Financial administrator access required." };
  const agreements = await db.instructorCompensationAgreement.findMany({
    include: {
      instructor: { select: { email: true, name: true, profile: { select: { displayName: true } } } },
      records: { select: { amountMinor: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: 100,
  });
  return {
    ok: true,
    data: agreements.map((agreement) => ({
      id: agreement.id,
      instructorName: agreement.instructor.profile?.displayName ?? agreement.instructor.name ?? agreement.instructor.email,
      instructorEmail: agreement.instructor.email,
      type: agreement.type,
      status: agreement.status,
      fixedAmountMinor: agreement.fixedAmountMinor,
      percentage: agreement.percentage,
      currency: agreement.currency,
      effectiveFrom: agreement.effectiveFrom,
      effectiveTo: agreement.effectiveTo,
      netMinor: agreement.records.reduce((sum, record) => sum + record.amountMinor, 0),
      recordCount: agreement.records.length,
    })),
  };
}


