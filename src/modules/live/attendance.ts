import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { canManageSession } from "@/modules/live/access";
import { checkinWindow, type SessionWindow } from "@/modules/live/lifecycle";
import { hashCheckinCode } from "@/modules/live/checkin";
import type { SessionUser } from "@/types/auth";
import type { LiveAttendanceMethod, LiveAttendanceStatus, Prisma } from "@prisma/client";

/**
 * Attendance service (Phase 11). Registration never implies attendance:
 * attendance rows exist only when recorded by a method — instructor/admin
 * manual entry, or a student typing the expiring session check-in code.
 * Manual edits are audited (session audit log + platform audit log).
 */

export type AttendanceResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "NOT_FOUND" | "FORBIDDEN" | "CONFLICT" | "VALIDATION"; message: string };

export interface MarkAttendanceInput {
  sessionId: string;
  userId: string;
  status: LiveAttendanceStatus;
  notes?: string;
}

/** Instructor/admin manual attendance (create or correct). */
export async function markAttendance(
  actor: SessionUser,
  input: MarkAttendanceInput,
): Promise<AttendanceResult<{ id: string; corrected: boolean }>> {
  const session = await db.liveSession.findUnique({ where: { id: input.sessionId }, select: { id: true, createdById: true, status: true, type: true } });
  if (!session) return { ok: false, code: "NOT_FOUND", message: "Session not found." };
  if (!(await canManageSession(actor, session))) {
    return { ok: false, code: "FORBIDDEN", message: "You can only record attendance for sessions you manage." };
  }
  const targetUser = await db.user.findUnique({ where: { id: input.userId }, select: { id: true } });
  if (!targetUser) return { ok: false, code: "VALIDATION", message: "Member not found." };

  const method: LiveAttendanceMethod = actor.role === "ADMIN" || actor.role === "SUPER_ADMIN" ? "MANUAL_ADMIN" : "MANUAL_INSTRUCTOR";
  const existing = await db.liveSessionAttendance.findUnique({
    where: { sessionId_userId: { sessionId: input.sessionId, userId: input.userId } },
    select: { id: true, status: true, method: true },
  });

  const row = await db.$transaction(async (tx) => {
    if (existing) {
      return tx.liveSessionAttendance.update({
        where: { id: existing.id },
        data: { status: input.status, method, recordedById: actor.id, updatedAt: new Date() },
        select: { id: true },
      });
    }
    return tx.liveSessionAttendance.create({
      data: {
        sessionId: input.sessionId,
        userId: input.userId,
        status: input.status,
        method,
        recordedById: actor.id,
      },
      select: { id: true },
    });
  });

  // Keep the registration row's attendance status in sync (REGISTERED/ATTENDED/ABSENT).
  await db.liveSessionRegistration.updateMany({
    where: { sessionId: input.sessionId, userId: input.userId, status: { in: ["REGISTERED", "ATTENDED", "ABSENT", "WAITLISTED"] } },
    data: { status: input.status === "ATTENDED" ? "ATTENDED" : input.status === "ABSENT" ? "ABSENT" : "REGISTERED" },
  });

  await db.liveSessionAuditLog.create({
    data: {
      sessionId: input.sessionId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: existing ? "attendance.correct" : "attendance.mark",
      targetType: "attendance",
      targetId: input.userId,
      metadata: { from: existing?.status ?? null, to: input.status, method, notes: input.notes ?? null },
    },
  }).catch(() => undefined);
  await writeAudit({
    actorId: actor.id, actorEmail: actor.email,
    action: existing ? "live.attendance.correct" : "live.attendance.mark",
    targetType: "liveSession", targetId: input.sessionId,
    metadata: { userId: input.userId, from: existing?.status ?? null, to: input.status },
  });

  return { ok: true, data: { id: row.id, corrected: Boolean(existing) } };
}

/** Student self check-in with the expiring session code. */
export async function checkinWithCode(
  user: SessionUser,
  sessionId: string,
  code: string,
): Promise<AttendanceResult<{ status: LiveAttendanceStatus }>> {
  const session = await db.liveSession.findUnique({
    where: { id: sessionId },
    select: { id: true, status: true, startsAt: true, endsAt: true, joinWindowMinutes: true, checkinCodeHash: true },
  });
  if (!session) return { ok: false, code: "NOT_FOUND", message: "Session not found." };
  if (!session.checkinCodeHash) return { ok: false, code: "CONFLICT", message: "No check-in code is active for this session." };
  if (!checkinWindow(session as SessionWindow)) {
    return { ok: false, code: "CONFLICT", message: "Check-in is closed for this session." };
  }
  const registration = await db.liveSessionRegistration.findUnique({
    where: { sessionId_userId: { sessionId, userId: user.id } },
    select: { id: true, status: true },
  });
  if (!registration || !["REGISTERED", "WAITLISTED", "ATTENDED", "ABSENT"].includes(registration.status)) {
    return { ok: false, code: "FORBIDDEN", message: "Only registered participants can check in." };
  }
  if (hashCheckinCode(code.trim()) !== session.checkinCodeHash) {
    return { ok: false, code: "VALIDATION", message: "That check-in code is not valid." };
  }

  const existing = await db.liveSessionAttendance.findUnique({
    where: { sessionId_userId: { sessionId, userId: user.id } },
    select: { id: true },
  });
  await db.$transaction(async (tx) => {
    if (existing) {
      await tx.liveSessionAttendance.update({
        where: { id: existing.id },
        data: { status: "ATTENDED", method: "CHECKIN_CODE", joinAt: existing ? undefined : new Date(), recordedById: user.id, updatedAt: new Date() },
      });
    } else {
      await tx.liveSessionAttendance.create({
        data: { sessionId, userId: user.id, status: "ATTENDED", method: "CHECKIN_CODE", joinAt: new Date(), recordedById: user.id },
      });
    }
    await tx.liveSessionRegistration.update({ where: { id: registration.id }, data: { status: "ATTENDED" } });
  });
  return { ok: true, data: { status: "ATTENDED" } };
}

/** Generates (or regenerates) the session check-in code; returns the raw code. */
export async function issueCheckinCode(
  actor: SessionUser,
  sessionId: string,
): Promise<AttendanceResult<{ code: string }>> {
  const session = await db.liveSession.findUnique({ where: { id: sessionId }, select: { id: true, createdById: true } });
  if (!session) return { ok: false, code: "NOT_FOUND", message: "Session not found." };
  if (!(await canManageSession(actor, session))) return { ok: false, code: "FORBIDDEN", message: "Not your session." };
  const { generateCheckinCode } = await import("@/modules/live/checkin");
  const code = generateCheckinCode();
  await db.liveSession.update({ where: { id: sessionId }, data: { checkinCodeHash: hashCheckinCode(code) } });
  await db.liveSessionAuditLog.create({
    data: { sessionId, actorId: actor.id, actorEmail: actor.email, action: "attendance.code_issued", targetType: "liveSession", targetId: sessionId },
  }).catch(() => undefined);
  return { ok: true, data: { code } };
}

/** Attendance report rows (instructor/admin; export uses the same data). */
export async function attendanceReport(
  actor: SessionUser,
  sessionId: string,
): Promise<AttendanceResult<{
  session: { title: string; startsAt: Date; timezone: string };
  rows: { userId: string; name: string | null; email: string | null; registrationStatus: string; attendanceStatus: string | null; method: string | null; joinAt: Date | null; updatedAt: Date | null }[];
}>> {
  const session = await db.liveSession.findUnique({ where: { id: sessionId }, select: { id: true, title: true, startsAt: true, timezone: true, createdById: true } });
  if (!session) return { ok: false, code: "NOT_FOUND", message: "Session not found." };
  if (!(await canManageSession(actor, session))) return { ok: false, code: "FORBIDDEN", message: "Not your session." };
  const registrations = await db.liveSessionRegistration.findMany({
    where: { sessionId, status: { not: "CANCELLED" } },
    include: {
      user: { select: { id: true, name: true, email: true } },
    },
    orderBy: { registeredAt: "asc" },
    take: 1000,
  });
  const attendance = await db.liveSessionAttendance.findMany({ where: { sessionId } });
  const byUser = new Map(attendance.map((row) => [row.userId, row]));
  return {
    ok: true,
    data: {
      session: { title: session.title, startsAt: session.startsAt, timezone: session.timezone },
      rows: registrations.map((row) => {
        const record = byUser.get(row.userId);
        return {
          userId: row.userId,
          name: row.user.name,
          email: row.user.email,
          registrationStatus: row.status,
          attendanceStatus: record?.status ?? null,
          method: record?.method ?? null,
          joinAt: record?.joinAt ?? null,
          updatedAt: record?.updatedAt ?? null,
        };
      }),
    },
  };
}

/** Student's own attended history. */
export async function listMyAttendance(userId: string, page = 1, pageSize = 15) {
  const where: Prisma.LiveSessionAttendanceWhereInput = { userId };
  const total = await db.liveSessionAttendance.count({ where });
  const items = await db.liveSessionAttendance.findMany({
    where,
    include: { session: { select: { slug: true, title: true, type: true, startsAt: true, timezone: true } } },
    orderBy: { updatedAt: "desc" },
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return { items, total, page, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}
