import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import type { SessionUser } from "@/types/auth";
import type { Prisma, XpEventType } from "@prisma/client";

/**
 * Phase 12 XP engine.
 *
 * - Points reward LEARNING only. There is deliberately no event type for
 *   deposits, profits, volume, leverage, trade counts or balances — the enum
 *   makes awarding XP for trading risk unrepresentable.
 * - The ledger is append-only: awards dedupe on a unique idempotencyKey
 *   (event:sourceId:userId), so retries and concurrent calls can never
 *   double-award. Corrections are compensating REVERSAL rows; transactions
 *   are never edited or deleted.
 * - All amounts are integers; all computation is server-side.
 */

const log = logger.child("learning:xp");

export type XpResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT"; message: string };

export const DEFAULT_XP_RULES: { eventType: XpEventType; points: number; description: string }[] = [
  { eventType: "LESSON_COMPLETED", points: 10, description: "Complete a required lesson" },
  { eventType: "QUIZ_PASSED", points: 20, description: "Pass a quiz" },
  { eventType: "MODULE_COMPLETED", points: 30, description: "Complete a course module (all required lessons)" },
  { eventType: "PATH_STAGE_COMPLETED", points: 50, description: "Complete a learning path stage (milestone)" },
  { eventType: "COURSE_COMPLETED", points: 100, description: "Complete a course" },
  { eventType: "GOAL_COMPLETED", points: 25, description: "Complete a learning goal" },
  { eventType: "PATH_COMPLETED", points: 150, description: "Complete a learning path" },
];

export function buildIdempotencyKey(eventType: XpEventType, sourceId: string, userId: string): string {
  return `${eventType}:${sourceId}:${userId}`;
}

/**
 * Awards XP for a learning event. Idempotent: the same (event, source, user)
 * returns the existing transaction instead of awarding again — safe under
 * concurrency (the unique constraint is the final guard).
 */
export async function awardXp(input: {
  userId: string;
  eventType: XpEventType;
  sourceType: string;
  sourceId: string;
  reason: string;
  now?: Date;
}): Promise<XpResult<{ points: number; awarded: boolean; transactionId: string }>> {
  const rule = await db.xPRule.findUnique({ where: { eventType: input.eventType } });
  const points = rule?.enabled === false ? 0 : (rule?.points ?? 0);
  if (points === 0) {
    // Disabled or unconfigured rule — honestly record nothing.
    return { ok: true, data: { points: 0, awarded: false, transactionId: "" } };
  }
  const key = buildIdempotencyKey(input.eventType, input.sourceId, input.userId);
  const existing = await db.xPTransaction.findUnique({ where: { idempotencyKey: key }, select: { id: true, points: true } });
  if (existing) {
    return { ok: true, data: { points: existing.points, awarded: false, transactionId: existing.id } };
  }
  try {
    const tx = await db.xPTransaction.create({
      data: {
        userId: input.userId,
        eventType: input.eventType,
        points,
        reason: input.reason,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        idempotencyKey: key,
      },
      select: { id: true },
    });
    return { ok: true, data: { points, awarded: true, transactionId: tx.id } };
  } catch (error) {
    // Unique violation = concurrent duplicate; resolve to the winner's row.
    if ((error as { code?: string }).code === "P2002" || String(error).includes("Unique constraint")) {
      const winner = await db.xPTransaction.findUnique({ where: { idempotencyKey: key }, select: { id: true, points: true } });
      if (winner) return { ok: true, data: { points: winner.points, awarded: false, transactionId: winner.id } };
    }
    log.error("xp award failed", { error: String(error) });
    return { ok: false, code: "CONFLICT", message: "XP award failed." };
  }
}

/**
 * Reverses a previous transaction with a compensating REVERSAL row (never a
 * delete or edit). Idempotent via its own key derived from the original.
 */
export async function reverseXpTransaction(input: {
  originalTransactionId: string;
  reason: string;
  actor: SessionUser;
}): Promise<XpResult<{ points: number }>> {
  const original = await db.xPTransaction.findUnique({ where: { id: input.originalTransactionId } });
  if (!original) return { ok: false, code: "NOT_FOUND", message: "XP transaction not found." };
  if (original.eventType === "REVERSAL") {
    return { ok: false, code: "VALIDATION", message: "A reversal cannot be reversed." };
  }
  const key = buildIdempotencyKey("REVERSAL", original.id, original.userId);
  const existing = await db.xPTransaction.findUnique({ where: { idempotencyKey: key }, select: { id: true } });
  if (existing) {
    return { ok: false, code: "CONFLICT", message: "This transaction is already reversed." };
  }
  await db.$transaction(async (tx) => {
    await tx.xPTransaction.create({
      data: {
        userId: original.userId,
        eventType: "REVERSAL",
        points: -original.points,
        reason: input.reason,
        sourceType: original.sourceType,
        sourceId: original.id,
        idempotencyKey: key,
        adminAdjustmentById: input.actor.id,
      },
    });
  });
  await writeAudit({
    actorId: input.actor.id,
    actorEmail: input.actor.email,
    action: "learning.xp.reverse",
    targetType: "xpTransaction",
    targetId: original.id,
    metadata: { points: -original.points, reason: input.reason },
  });
  return { ok: true, data: { points: -original.points } };
}

/** Admin manual adjustment (award or deduct) — audited, idempotent per call key. */
export async function adminAdjustXp(input: {
  actor: SessionUser;
  userId: string;
  points: number;
  reason: string;
  adjustmentKey?: string;
}): Promise<XpResult<{ points: number }>> {
  if (!(input.actor.role === "ADMIN" || input.actor.role === "SUPER_ADMIN")) {
    return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  }
  if (!Number.isInteger(input.points) || input.points === 0) {
    return { ok: false, code: "VALIDATION", message: "Adjustment must be a non-zero integer." };
  }
  if (input.reason.trim().length < 3) {
    return { ok: false, code: "VALIDATION", message: "A reason is required for adjustments." };
  }
  const target = await db.user.findUnique({ where: { id: input.userId }, select: { id: true } });
  if (!target) return { ok: false, code: "NOT_FOUND", message: "Member not found." };
  const key = `ADMIN_ADJUSTMENT:${input.adjustmentKey ?? `${Date.now()}:${input.actor.id}`}:${input.userId}`;
  try {
    await db.xPTransaction.create({
      data: {
        userId: input.userId,
        eventType: input.points > 0 ? "ADMIN_ADJUSTMENT" : "REVERSAL",
        points: input.points,
        reason: input.reason.trim(),
        sourceType: "ADMIN_ADJUSTMENT",
        idempotencyKey: key,
        adminAdjustmentById: input.actor.id,
      },
      select: { id: true },
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002" || String(error).includes("Unique constraint")) {
      return { ok: false, code: "CONFLICT", message: "This adjustment was already applied." };
    }
    throw error;
  }
  await writeAudit({
    actorId: input.actor.id,
    actorEmail: input.actor.email,
    action: "learning.xp.adjust",
    targetType: "user",
    targetId: input.userId,
    metadata: { points: input.points, reason: input.reason.trim() },
  });
  return { ok: true, data: { points: input.points } };
}

export async function upsertXpRule(input: {
  actor: SessionUser;
  eventType: XpEventType;
  points: number;
  description?: string;
  enabled?: boolean;
}): Promise<XpResult<{ id: string }>> {
  if (!(input.actor.role === "ADMIN" || input.actor.role === "SUPER_ADMIN")) {
    return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  }
  if (!Number.isInteger(input.points) || input.points < 0 || input.points > 10_000) {
    return { ok: false, code: "VALIDATION", message: "Points must be an integer between 0 and 10 000." };
  }
  const rule = await db.xPRule.upsert({
    where: { eventType: input.eventType },
    create: {
      eventType: input.eventType,
      points: input.points,
      description: input.description ?? DEFAULT_XP_RULES.find((rule_) => rule_.eventType === input.eventType)?.description ?? "Configured reward",
      enabled: input.enabled ?? true,
    },
    update: {
      ...(input.points !== undefined ? { points: input.points } : {}),
      ...(input.description ? { description: input.description } : {}),
      ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
    },
    select: { id: true },
  });
  await writeAudit({
    actorId: input.actor.id,
    actorEmail: input.actor.email,
    action: "learning.xp.rule.update",
    targetType: "xpRule",
    targetId: rule.id,
    metadata: { eventType: input.eventType, points: input.points, enabled: input.enabled ?? true },
  });
  return { ok: true, data: { id: rule.id } };
}

export async function xpTotals(userId: string): Promise<{ total: number; byType: { eventType: string; points: number; count: number }[] }> {
  const [aggregate, grouped] = await Promise.all([
    db.xPTransaction.aggregate({ where: { userId }, _sum: { points: true } }),
    db.xPTransaction.groupBy({ by: ["eventType"], where: { userId }, _sum: { points: true }, _count: { id: true } }),
  ]);
  return {
    total: aggregate._sum.points ?? 0,
    byType: grouped.map((row) => ({ eventType: row.eventType, points: row._sum.points ?? 0, count: row._count.id })),
  };
}

export async function xpHistory(userId: string, page = 1, pageSize = 20) {
  const where: Prisma.XPTransactionWhereInput = { userId };
  const [total, items] = await Promise.all([
    db.xPTransaction.count({ where }),
    db.xPTransaction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return { items, total, page, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

/** XP earned within a period (analytics). */
export async function xpEarnedSince(userId: string, since: Date): Promise<number> {
  const aggregate = await db.xPTransaction.aggregate({
    where: { userId, createdAt: { gte: since } },
    _sum: { points: true },
  });
  return aggregate._sum.points ?? 0;
}
