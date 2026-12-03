import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { canRegisterSession, type AccessSession } from "@/modules/live/access";
import { statusAcceptsRegistration } from "@/modules/live/lifecycle";
import { createRegistrationReminders, notifyRegistrationEvent, cancelPendingReminders } from "@/modules/live/reminders";
import type { SessionUser } from "@/types/auth";
import type { Prisma } from "@prisma/client";

/**
 * Registration service (Phase 11).
 *
 * Capacity is enforced with an ATOMIC conditional increment:
 *   updateMany({ where: { id, registrationCount: { lt: capacity } }, data: { increment } })
 * Two simultaneous registrations cannot exceed capacity — the loser sees
 * zero updated rows and flows to the waitlist (when enabled). Waitlist
 * promotion is transactional and audited. Registration rows are unique per
 * (session, user) — duplicates update in place, never double-count.
 */

export type RegistrationResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "NOT_FOUND" | "FORBIDDEN" | "CONFLICT" | "VALIDATION"; message: string };

export interface RegisterOutcome {
  status: "REGISTERED" | "WAITLISTED";
  position: number | null;
}

export async function registerForSession(
  user: SessionUser,
  sessionId: string,
): Promise<RegistrationResult<RegisterOutcome>> {
  const session = await db.liveSession.findUnique({ where: { id: sessionId } });
  if (!session) return { ok: false, code: "NOT_FOUND", message: "Session not found." };

  const gate = await canRegisterSession(user, session as AccessSession & { registrationDeadline: Date | null });
  if (!gate.allowed) {
    const { visibilityDeniedMessage } = await import("@/modules/live/access");
    return { ok: false, code: "FORBIDDEN", message: visibilityDeniedMessage(gate.reason) };
  }
  if (!statusAcceptsRegistration(session.status)) {
    return { ok: false, code: "CONFLICT", message: "Registration is not open for this session." };
  }

  const now = new Date();
  const outcome = await db.$transaction(async (tx) => {
    const existing = await tx.liveSessionRegistration.findUnique({
      where: { sessionId_userId: { sessionId, userId: user.id } },
    });
    if (existing && (existing.status === "REGISTERED" || existing.status === "WAITLISTED" || existing.status === "ATTENDED")) {
      return { duplicate: true as const, status: existing.status, position: existing.waitlistPosition };
    }

    // Capacity gate (atomic): only increments while the count is below capacity.
    let seatGranted = true;
    if (session.capacity !== null) {
      const claimed = await tx.liveSession.updateMany({
        where: { id: sessionId, registrationCount: { lt: session.capacity } },
        data: { registrationCount: { increment: 1 } },
      });
      seatGranted = claimed.count === 1;
    }

    if (!seatGranted) {
      if (!session.waitlistEnabled) {
        return { duplicate: false as const, status: "FULL" as const, position: null };
      }
      const waitlistCount = await tx.liveSessionRegistration.count({
        where: { sessionId, status: "WAITLISTED" },
      });
      const row = existing
        ? await tx.liveSessionRegistration.update({
            where: { id: existing.id },
            data: { status: "WAITLISTED", waitlistPosition: waitlistCount + 1, cancelledAt: null, registeredAt: now, updatedAt: now },
          })
        : await tx.liveSessionRegistration.create({
            data: { sessionId, userId: user.id, status: "WAITLISTED", waitlistPosition: waitlistCount + 1 },
          });
      return { duplicate: false as const, status: "WAITLISTED" as const, position: row.waitlistPosition };
    }

    const row = existing
      ? await tx.liveSessionRegistration.update({
          where: { id: existing.id },
          data: { status: "REGISTERED", waitlistPosition: null, cancelledAt: null, registeredAt: now, updatedAt: now },
        })
      : await tx.liveSessionRegistration.create({
          data: { sessionId, userId: user.id, status: "REGISTERED" },
        });
    return { duplicate: false as const, status: "REGISTERED" as const, position: null, registrationId: row.id };
  });

  if (outcome.duplicate) {
    return { ok: false, code: "CONFLICT", message: "You are already registered for this session." };
  }
  if (outcome.status === "FULL") {
    return { ok: false, code: "CONFLICT", message: "This session is full." };
  }

  // Post-transaction side effects: reminders (idempotent) + notifications.
  if (outcome.status === "REGISTERED") {
    await createRegistrationReminders(sessionId, user.id, session.startsAt);
    await notifyRegistrationEvent({ kind: "CONFIRMED", sessionId, sessionSlug: session.slug, userId: user.id, startsAt: session.startsAt, timezone: session.timezone, title: session.title });
  } else {
    await notifyRegistrationEvent({ kind: "WAITLISTED", sessionId, sessionSlug: session.slug, userId: user.id, startsAt: session.startsAt, timezone: session.timezone, title: session.title });
  }

  await writeAudit({
    actorId: user.id, actorEmail: user.email,
    action: outcome.status === "REGISTERED" ? "live.registration.create" : "live.registration.waitlist",
    targetType: "liveSession", targetId: sessionId,
    metadata: { userId: user.id },
  });
  await db.liveSessionAuditLog.create({
    data: { sessionId, actorId: user.id, actorEmail: user.email, action: `registration.${outcome.status.toLowerCase()}`, targetType: "registration", targetId: user.id },
  }).catch(() => undefined);

  return { ok: true, data: { status: outcome.status, position: outcome.position } };
}

export async function cancelRegistration(
  user: SessionUser,
  sessionId: string,
): Promise<RegistrationResult<{ cancelled: boolean }>> {
  const session = await db.liveSession.findUnique({ where: { id: sessionId } });
  if (!session) return { ok: false, code: "NOT_FOUND", message: "Session not found." };
  const registration = await db.liveSessionRegistration.findUnique({
    where: { sessionId_userId: { sessionId, userId: user.id } },
  });
  if (!registration || (registration.status !== "REGISTERED" && registration.status !== "WAITLISTED")) {
    return { ok: false, code: "NOT_FOUND", message: "You are not registered for this session." };
  }
  const wasRegistered = registration.status === "REGISTERED";

  const promotedUserId = await db.$transaction(async (tx) => {
    await tx.liveSessionRegistration.update({
      where: { id: registration.id },
      data: { status: "CANCELLED", cancelledAt: new Date(), waitlistPosition: null },
    });
    if (wasRegistered && session.capacity !== null) {
      await tx.liveSession.update({
        where: { id: sessionId },
        data: { registrationCount: { decrement: 1 } },
      });
      // Promote the earliest waitlisted student into the freed seat (if any).
      return promoteFirstWaitlisted(tx, session);
    }
    return null;
  });

  if (promotedUserId) {
    // The promoted student gets the standard reminder jobs for their new seat.
    const { reminderSchedule } = await import("@/modules/live/lifecycle");
    await db.liveSessionReminder.createMany({
      data: reminderSchedule(session.startsAt, new Date()).map((item) => ({
        sessionId,
        userId: promotedUserId,
        kind: item.kind,
        scheduledFor: item.scheduledFor,
      })),
      skipDuplicates: true,
    }).catch(() => undefined);
    await notifyRegistrationEvent({ kind: "PROMOTED", sessionId, sessionSlug: session.slug, userId: promotedUserId, startsAt: session.startsAt, timezone: session.timezone, title: session.title });
    await db.liveSessionAuditLog.create({
      data: { sessionId, actorId: user.id, actorEmail: user.email, action: "registration.waitlist_promoted", targetType: "registration", targetId: promotedUserId },
    }).catch(() => undefined);
  }

  await cancelPendingReminders(sessionId, user.id);
  await notifyRegistrationEvent({ kind: "CANCELLED_BY_STUDENT", sessionId, sessionSlug: session.slug, userId: user.id, startsAt: session.startsAt, timezone: session.timezone, title: session.title });
  await writeAudit({ actorId: user.id, actorEmail: user.email, action: "live.registration.cancel", targetType: "liveSession", targetId: sessionId, metadata: { userId: user.id } });
  await db.liveSessionAuditLog.create({
    data: { sessionId, actorId: user.id, actorEmail: user.email, action: "registration.cancelled", targetType: "registration", targetId: user.id },
  }).catch(() => undefined);
  return { ok: true, data: { cancelled: true } };
}

/** Promotes the earliest WAITLISTED row into a REGISTERED seat. */
async function promoteFirstWaitlisted(
  tx: Prisma.TransactionClient,
  session: { id: string; capacity: number | null; startsAt: Date; timezone: string; title: string },
): Promise<string | null> {
  if (session.capacity !== null) {
    const claimed = await tx.liveSession.updateMany({
      where: { id: session.id, registrationCount: { lt: session.capacity } },
      data: { registrationCount: { increment: 1 } },
    });
    if (claimed.count === 0) return null;
  }
  const next = await tx.liveSessionRegistration.findFirst({
    where: { sessionId: session.id, status: "WAITLISTED" },
    orderBy: [{ waitlistPosition: "asc" }, { registeredAt: "asc" }],
    select: { id: true, userId: true },
  });
  if (!next) {
    if (session.capacity !== null) {
      // Nobody to promote — give the claimed seat back.
      await tx.liveSession.update({ where: { id: session.id }, data: { registrationCount: { decrement: 1 } } });
    }
    return null;
  }
  await tx.liveSessionRegistration.update({
    where: { id: next.id },
    data: { status: "REGISTERED", waitlistPosition: null, updatedAt: new Date() },
  });
  return next.userId;
}

/** Admin/instructor waitlist promotion (manual). */
export async function promoteWaitlist(
  actor: SessionUser,
  sessionId: string,
): Promise<RegistrationResult<{ promotedUserId: string | null }>> {
  const session = await db.liveSession.findUnique({ where: { id: sessionId } });
  if (!session) return { ok: false, code: "NOT_FOUND", message: "Session not found." };
  const { canManageSession } = await import("@/modules/live/access");
  if (!(await canManageSession(actor, session))) {
    return { ok: false, code: "FORBIDDEN", message: "You can only manage sessions you are assigned to." };
  }
  const promotedUserId = await db.$transaction(async (tx) => promoteFirstWaitlisted(tx, session));
  if (promotedUserId) {
    const { notifyRegistrationEvent } = await import("@/modules/live/reminders");
    await notifyRegistrationEvent({ kind: "PROMOTED", sessionId, sessionSlug: session.slug, userId: promotedUserId, startsAt: session.startsAt, timezone: session.timezone, title: session.title });
    const { reminderSchedule } = await import("@/modules/live/lifecycle");
    await db.liveSessionReminder.createMany({
      data: reminderSchedule(session.startsAt).map((item) => ({
        sessionId,
        userId: promotedUserId,
        kind: item.kind,
        scheduledFor: item.scheduledFor,
      })),
      skipDuplicates: true,
    }).catch(() => undefined);
    await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "live.registration.waitlist_promote", targetType: "liveSession", targetId: sessionId, metadata: { userId: promotedUserId } });
  }
  return { ok: true, data: { promotedUserId } };
}

/** Instructor/admin registration list. */
export async function listRegistrations(
  actor: SessionUser,
  sessionId: string,
  options: { status?: "REGISTERED" | "WAITLISTED" | "CANCELLED" | "ATTENDED" | "ABSENT" } = {},
): Promise<RegistrationResult<{ rows: { id: string; status: string; registeredAt: Date; waitlistPosition: number | null; user: { id: string; name: string | null; email: string; profile: { displayName: string | null } | null } }[] }>> {
  const session = await db.liveSession.findUnique({ where: { id: sessionId }, select: { id: true, createdById: true } });
  if (!session) return { ok: false, code: "NOT_FOUND", message: "Session not found." };
  const { canManageSession } = await import("@/modules/live/access");
  if (!(await canManageSession(actor, session))) {
    return { ok: false, code: "FORBIDDEN", message: "You can only view sessions you manage." };
  }
  const rows = await db.liveSessionRegistration.findMany({
    where: { sessionId, ...(options.status ? { status: options.status } : {}) },
    include: { user: { select: { id: true, name: true, email: true, profile: { select: { displayName: true } } } } },
    orderBy: [{ status: "asc" }, { registeredAt: "asc" }],
    take: 500,
  });
  return { ok: true, data: { rows } };
}

/** Student's own registration state (detail page rendering). */
export async function getMyRegistration(userId: string, sessionId: string) {
  return db.liveSessionRegistration.findUnique({
    where: { sessionId_userId: { sessionId, userId } },
    select: { id: true, status: true, waitlistPosition: true, registeredAt: true },
  });
}
