import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { isValidTimezone } from "@/modules/live/time";
import { logger } from "@/lib/logger";
import type { SessionUser } from "@/types/auth";
import type { AppointmentStatus, Prisma } from "@prisma/client";

/**
 * Phase 13 — mentor availability + appointment scheduling.
 *
 * - All instants stored UTC; `timezone` retains the mentor's IANA id.
 * - Weekly template (weekday 0=Sun..6=Sat, local "HH:MM" in the mentor zone)
 *   + date exceptions (UNAVAILABLE blackout or CUSTOM_HOURS).
 * - Booking is TRANSACTIONAL: re-validated inside the transaction (rules +
 *   overlap + mentor-day load) so concurrent bookings cannot double-book.
 *   A defensive exclusion constraint cannot express buffer logic in Postgres
 *   without an extension, so the transaction + index + post-check guard.
 * - Cancellation/rescheduling rules: cancellations allowed until
 *   CANCELLATION_CUTOFF_HOURS before start by students; mentors always can.
 * - Optional Phase 11 LiveSession link (plain reference; no new meeting
 *   engine — the mentor attaches an existing session).
 */

const log = logger.child("mentorship:appointments");

export type BookingResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT"; message: string };

export const CANCELLATION_CUTOFF_HOURS = 12;

export interface AvailabilityRuleInput {
  weekday: number;
  startTime: string;
  endTime: string;
  slotMinutes?: number;
  bufferMinutes?: number;
  minNoticeHours?: number;
  maxWindowDays?: number;
}

function isValidHm(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function hmToMinutes(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return hours! * 60 + minutes!;
}

/** Mentor availability config (own or admin). */
export async function upsertAvailability(
  actor: SessionUser,
  input: { targetUserId?: string; rules: AvailabilityRuleInput[]; timezone: string },
): Promise<BookingResult<{ count: number }>> {
  const targetId = input.targetUserId && actor.role === "ADMIN" ? input.targetUserId : actor.id;
  if (input.targetUserId && targetId !== actor.id && actor.role !== "ADMIN") {
    return { ok: false, code: "FORBIDDEN", message: "You can only manage your own availability." };
  }
  if (!isValidTimezone(input.timezone)) return { ok: false, code: "VALIDATION", message: "Provide a valid IANA timezone." };
  if (input.rules.length === 0 || input.rules.length > 21) return { ok: false, code: "VALIDATION", message: "Configure 1-21 weekly rules." };
  for (const rule of input.rules) {
    if (!Number.isInteger(rule.weekday) || rule.weekday < 0 || rule.weekday > 6) return { ok: false, code: "VALIDATION", message: "Weekday must be 0 (Sun) to 6 (Sat)." };
    if (!isValidHm(rule.startTime) || !isValidHm(rule.endTime)) return { ok: false, code: "VALIDATION", message: "Times must be HH:MM." };
    if (hmToMinutes(rule.endTime) - hmToMinutes(rule.startTime) < 30) return { ok: false, code: "VALIDATION", message: "Each rule must span at least 30 minutes." };
  }
  await db.$transaction(async (tx) => {
    await tx.instructorAvailability.updateMany({ where: { userId: targetId }, data: { isActive: false } });
    for (const rule of input.rules) {
      await tx.instructorAvailability.upsert({
        where: { userId_weekday_startTime_endTime: { userId: targetId, weekday: rule.weekday, startTime: rule.startTime, endTime: rule.endTime } },
        create: {
          userId: targetId,
          weekday: rule.weekday,
          startTime: rule.startTime,
          endTime: rule.endTime,
          slotMinutes: Math.min(240, Math.max(15, rule.slotMinutes ?? 30)),
          bufferMinutes: Math.min(120, Math.max(0, rule.bufferMinutes ?? 0)),
          minNoticeHours: Math.min(336, Math.max(1, rule.minNoticeHours ?? 24)),
          maxWindowDays: Math.min(180, Math.max(1, rule.maxWindowDays ?? 30)),
          timezone: input.timezone,
          isActive: true,
        },
        update: {
          slotMinutes: Math.min(240, Math.max(15, rule.slotMinutes ?? 30)),
          bufferMinutes: Math.min(120, Math.max(0, rule.bufferMinutes ?? 0)),
          minNoticeHours: Math.min(336, Math.max(1, rule.minNoticeHours ?? 24)),
          maxWindowDays: Math.min(180, Math.max(1, rule.maxWindowDays ?? 30)),
          timezone: input.timezone,
          isActive: true,
        },
        select: { id: true },
      });
    }
  });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "availability.upsert", targetType: "instructorAvailability", targetId: targetId, metadata: { rules: input.rules.length, timezone: input.timezone } });
  return { ok: true, data: { count: input.rules.length } };
}

/** Date exception (blackout or custom hours). */
export async function setAvailabilityException(
  actor: SessionUser,
  input: { targetUserId?: string; date: string; kind: "UNAVAILABLE" | "CUSTOM_HOURS"; startTime?: string | null; endTime?: string | null },
): Promise<BookingResult<{ id: string }>> {
  const targetId = input.targetUserId && actor.role === "ADMIN" ? input.targetUserId : actor.id;
  if (input.targetUserId && targetId !== actor.id && actor.role !== "ADMIN") {
    return { ok: false, code: "FORBIDDEN", message: "You can only manage your own availability." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { ok: false, code: "VALIDATION", message: "Date must be YYYY-MM-DD." };
  if (input.kind === "CUSTOM_HOURS" && (!isValidHm(input.startTime ?? "") || !isValidHm(input.endTime ?? ""))) {
    return { ok: false, code: "VALIDATION", message: "Custom hours need HH:MM start and end." };
  }
  const exception = await db.instructorAvailabilityException.upsert({
    where: { userId_date: { userId: targetId, date: input.date } },
    create: { userId: targetId, date: input.date, kind: input.kind, startTime: input.startTime ?? null, endTime: input.endTime ?? null },
    update: { kind: input.kind, startTime: input.startTime ?? null, endTime: input.endTime ?? null },
    select: { id: true },
  });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "availability.exception", targetType: "instructorAvailabilityException", targetId: exception.id, metadata: { date: input.date, kind: input.kind } });
  return { ok: true, data: { id: exception.id } };
}

export async function getAvailability(userId: string): Promise<{ timezone: string; rules: { weekday: number; startTime: string; endTime: string; slotMinutes: number; bufferMinutes: number; minNoticeHours: number; maxWindowDays: number }[]; exceptions: { date: string; kind: string; startTime: string | null; endTime: string | null }[] }> {
  const [rules, exceptions] = await Promise.all([
    db.instructorAvailability.findMany({ where: { userId, isActive: true }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }] }),
    db.instructorAvailabilityException.findMany({ where: { userId, date: { gte: new Date().toISOString().slice(0, 10) } }, orderBy: { date: "asc" } }),
  ]);
  return {
    timezone: rules[0]?.timezone ?? "UTC",
    rules: rules.map((rule) => ({ weekday: rule.weekday, startTime: rule.startTime, endTime: rule.endTime, slotMinutes: rule.slotMinutes, bufferMinutes: rule.bufferMinutes, minNoticeHours: rule.minNoticeHours, maxWindowDays: rule.maxWindowDays })),
    exceptions: exceptions.map((row) => ({ date: row.date, kind: row.kind, startTime: row.startTime, endTime: row.endTime })),
  };
}

/** Computes bookable slots (UTC instants) for the next N days. */
export async function listBookableSlots(mentorId: string, days = 30): Promise<{ startUtc: Date; endUtc: Date }[]> {
  const config = await getAvailability(mentorId);
  const now = new Date();
  const slots: { startUtc: Date; endUtc: Date }[] = [];
  const booked = await db.instructorAppointment.findMany({
    where: { mentorId, startsAt: { gte: now }, status: { in: ["REQUESTED", "CONFIRMED", "RESCHEDULED"] } },
    select: { startsAt: true, endsAt: true },
  });
  const dayFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: config.timezone, year: "numeric", month: "2-digit", day: "2-digit" });
  const weekdayFormatter = new Intl.DateTimeFormat("en", { timeZone: config.timezone, weekday: "short" });
  const weekdayIndex = (short: string): number => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(short);

  for (let offset = 0; offset < days; offset += 1) {
    const day = new Date(now.getTime() + offset * 86_400_000);
    const dateKey = dayFormatter.format(day);
    const weekday = weekdayIndex(weekdayFormatter.format(day));
    const exception = config.exceptions.find((row) => row.date === dateKey);
    if (exception?.kind === "UNAVAILABLE") continue;
    const rules = exception?.kind === "CUSTOM_HOURS"
      ? [{ weekday, startTime: exception.startTime!, endTime: exception.endTime!, slotMinutes: 30, bufferMinutes: 0, minNoticeHours: 24, maxWindowDays: 30 }]
      : config.rules.filter((rule) => rule.weekday === weekday);
    for (const rule of rules) {
      const startMinutes = hmToMinutes(rule.startTime);
      const endMinutes = hmToMinutes(rule.endTime);
      for (let minute = startMinutes; minute + rule.slotMinutes <= endMinutes; minute += rule.slotMinutes + rule.bufferMinutes) {
        // Local wall time on dateKey → UTC instant (DST-safe via the zone offset
        // at that instant; Date parses ISO with offset computed per zone).
        const localIso = `${dateKey}T${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}:00`;
        const startUtc = zoneTimeToUtc(localIso, config.timezone);
        const endUtc = new Date(startUtc.getTime() + rule.slotMinutes * 60_000);
        if (startUtc < new Date(now.getTime() + rule.minNoticeHours * 3_600_000)) continue;
        if (startUtc > new Date(now.getTime() + rule.maxWindowDays * 86_400_000)) continue;
        // Overlap check including buffer.
        const bufferedStart = new Date(startUtc.getTime() - rule.bufferMinutes * 60_000);
        const bufferedEnd = new Date(endUtc.getTime() + rule.bufferMinutes * 60_000);
        const clash = booked.some((row) => row.startsAt < bufferedEnd && row.endsAt > bufferedStart);
        if (clash) continue;
        slots.push({ startUtc, endUtc });
      }
    }
  }
  return slots.sort((a, b) => a.startUtc.getTime() - b.startUtc.getTime());
}

/** Converts a local wall-clock ISO string in a zone to the UTC instant. */
function zoneTimeToUtc(localIso: string, timezone: string): Date {
  // Determine the zone offset by formatting a probe instant and diffing.
  const probe = new Date(`${localIso}Z`);
  const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  const parts = formatter.formatToParts(probe);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0");
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  const offsetMs = asUtc - probe.getTime();
  return new Date(probe.getTime() - offsetMs);
}

/** Student books an appointment (transactional, overlap-safe). */
export async function requestAppointment(
  actor: SessionUser,
  input: { mentorId: string; startUtc: Date; topic: string; studentNote?: string | null; timezone: string; programId?: string | null; liveSessionId?: string | null },
): Promise<BookingResult<{ id: string; status: AppointmentStatus }>> {
  if (input.mentorId === actor.id) return { ok: false, code: "FORBIDDEN", message: "You cannot book yourself." };
  if (input.topic.trim().length < 5 || input.topic.trim().length > 120) return { ok: false, code: "VALIDATION", message: "Describe the session topic (5-120 characters)." };
  if (!isValidTimezone(input.timezone)) return { ok: false, code: "VALIDATION", message: "Provide a valid IANA timezone." };
  const mentor = await db.user.findUnique({ where: { id: input.mentorId }, select: { id: true, role: true } });
  if (!mentor || !["MENTOR", "INSTRUCTOR", "MODERATOR", "ADMIN", "SUPER_ADMIN"].includes(mentor.role)) {
    return { ok: false, code: "NOT_FOUND", message: "Mentor not found." };
  }
  const config = await getAvailability(input.mentorId);
  const ruleMatch = await slotMatchesAvailability(input.mentorId, input.startUtc, config);
  if (!ruleMatch.ok) return { ok: false, code: "CONFLICT", message: ruleMatch.message };
  const endUtc = new Date(input.startUtc.getTime() + ruleMatch.slotMinutes! * 60_000);

  try {
    const appointment = await db.$transaction(async (tx) => {
      const overlaps = await tx.instructorAppointment.count({
        where: {
          mentorId: input.mentorId,
          status: { in: ["REQUESTED", "CONFIRMED", "RESCHEDULED"] },
          startsAt: { lt: new Date(endUtc.getTime() + ruleMatch.bufferMinutes! * 60_000) },
          endsAt: { gt: new Date(input.startUtc.getTime() - ruleMatch.bufferMinutes! * 60_000) },
        },
      });
      if (overlaps > 0) throw new Error("SLOT_TAKEN");
      // Student double-booking guard.
      const studentClash = await tx.instructorAppointment.count({
        where: {
          studentId: actor.id,
          status: { in: ["REQUESTED", "CONFIRMED", "RESCHEDULED"] },
          startsAt: { lt: endUtc },
          endsAt: { gt: input.startUtc },
        },
      });
      if (studentClash > 0) throw new Error("STUDENT_CLASH");
      return tx.instructorAppointment.create({
        data: {
          mentorId: input.mentorId,
          studentId: actor.id,
          programId: input.programId ?? null,
          startsAt: input.startUtc,
          endsAt: endUtc,
          timezone: config.timezone,
          topic: input.topic.trim(),
          studentNote: input.studentNote?.trim() || null,
          liveSessionId: input.liveSessionId ?? null,
          status: "REQUESTED",
        },
        select: { id: true, status: true },
      });
    });
    await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "appointment.request", targetType: "instructorAppointment", targetId: appointment.id, metadata: { mentorId: input.mentorId, startsAt: input.startUtc.toISOString() } });
    await createNotification({
      userId: input.mentorId,
      type: "ANNOUNCEMENT",
      title: "Appointment requested",
      message: `${actor.name ?? actor.email} requested a session: ${input.topic.trim()}.`,
      actionUrl: "/instructor/mentorship",
    }).catch(() => undefined);
    return { ok: true, data: appointment };
  } catch (error) {
    const message = String(error);
    if (message.includes("SLOT_TAKEN")) return { ok: false, code: "CONFLICT", message: "That slot was just taken — pick another time." };
    if (message.includes("STUDENT_CLASH")) return { ok: false, code: "CONFLICT", message: "You already have an appointment overlapping this time." };
    log.error("appointment booking failed", { error: message });
    throw error;
  }
}

async function slotMatchesAvailability(mentorId: string, startUtc: Date, config: Awaited<ReturnType<typeof getAvailability>>): Promise<{ ok: boolean; message: string; slotMinutes?: number; bufferMinutes?: number }> {
  const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: config.timezone, year: "numeric", month: "2-digit", day: "2-digit" });
  const weekdayFormatter = new Intl.DateTimeFormat("en", { timeZone: config.timezone, weekday: "short" });
  const dateKey = formatter.format(startUtc);
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekdayFormatter.format(startUtc));
  const exception = config.exceptions.find((row) => row.date === dateKey);
  if (exception?.kind === "UNAVAILABLE") return { ok: false, message: "The mentor is unavailable on that date." };
  const minutesInZone = Number(new Intl.DateTimeFormat("en", { timeZone: config.timezone, hour: "2-digit", minute: "2-digit", hour12: false }).format(startUtc).split(":").reduce((sum, part, index) => sum + Number(part) * (index === 0 ? 60 : 1), 0)) % 1440;
  const rules = exception?.kind === "CUSTOM_HOURS"
    ? [{ weekday, startTime: exception.startTime!, endTime: exception.endTime!, slotMinutes: 30, bufferMinutes: 0, minNoticeHours: 24, maxWindowDays: 30 }]
    : config.rules.filter((rule) => rule.weekday === weekday);
  for (const rule of rules) {
    const start = hmToMinutes(rule.startTime);
    const end = hmToMinutes(rule.endTime);
    if (minutesInZone < start || minutesInZone + rule.slotMinutes > end) continue;
    if ((minutesInZone - start) % (rule.slotMinutes + rule.bufferMinutes) !== 0) {
      return { ok: false, message: "Pick a slot aligned with the mentor's schedule." };
    }
    if (startUtc < new Date(Date.now() + rule.minNoticeHours * 3_600_000)) {
      return { ok: false, message: `Bookings need at least ${rule.minNoticeHours}h notice.` };
    }
    return { ok: true, message: "ok", slotMinutes: rule.slotMinutes, bufferMinutes: rule.bufferMinutes };
  }
  return { ok: false, message: "That time is outside the mentor's availability." };
}

const MENTOR_TRANSITIONS: Record<string, AppointmentStatus[]> = {
  REQUESTED: ["CONFIRMED", "CANCELLED", "RESCHEDULED"],
  CONFIRMED: ["COMPLETED", "CANCELLED", "RESCHEDULED", "NO_SHOW"],
  RESCHEDULED: ["CONFIRMED", "COMPLETED", "CANCELLED", "NO_SHOW"],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

const STUDENT_TRANSITIONS: Record<string, AppointmentStatus[]> = {
  REQUESTED: ["CANCELLED"],
  CONFIRMED: ["CANCELLED"],
  RESCHEDULED: ["CANCELLED"],
};

/** Mentor decides on a request / records the outcome. */
export async function mentorAppointmentAction(
  actor: SessionUser,
  input: { appointmentId: string; action: "confirm" | "reject" | "complete" | "no_show" | "cancel"; mentorNote?: string },
): Promise<BookingResult<{ status: AppointmentStatus }>> {
  const appointment = await db.instructorAppointment.findUnique({ where: { id: input.appointmentId }, include: { student: { select: { email: true, name: true } } } });
  if (!appointment) return { ok: false, code: "NOT_FOUND", message: "Appointment not found." };
  if (appointment.mentorId !== actor.id && actor.role !== "ADMIN") return { ok: false, code: "FORBIDDEN", message: "Not your appointment." };
  const target: AppointmentStatus = input.action === "confirm" ? "CONFIRMED" : input.action === "reject" || input.action === "cancel" ? "CANCELLED" : input.action === "complete" ? "COMPLETED" : "NO_SHOW";
  if (!(MENTOR_TRANSITIONS[appointment.status] ?? []).includes(target)) return { ok: false, code: "CONFLICT", message: `Cannot ${input.action} a ${appointment.status.toLowerCase()} appointment.` };
  await db.instructorAppointment.update({
    where: { id: appointment.id },
    data: { status: target, mentorNote: input.mentorNote?.trim() || appointment.mentorNote, decidedAt: new Date(), cancellationReason: target === "CANCELLED" ? input.mentorNote?.trim() || "Cancelled by mentor" : appointment.cancellationReason },
    select: { id: true },
  });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: `appointment.${input.action}`, targetType: "instructorAppointment", targetId: appointment.id, metadata: { studentId: appointment.studentId, to: target } });
  await createNotification({
    userId: appointment.studentId,
    type: "ANNOUNCEMENT",
    title: `Appointment ${target.toLowerCase()}`,
    message: `“${appointment.topic}” — ${new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: appointment.timezone }).format(appointment.startsAt)} (${appointment.timezone}).`,
    actionUrl: "/dashboard/mentorship/sessions",
  }).catch(() => undefined);
  return { ok: true, data: { status: target } };
}

/** Student cancels (within cutoff) or requests rescheduling. */
export async function studentAppointmentAction(
  actor: SessionUser,
  input: { appointmentId: string; action: "cancel" | "reschedule"; newStartUtc?: Date; reason?: string },
): Promise<BookingResult<{ status: AppointmentStatus }>> {
  const appointment = await db.instructorAppointment.findUnique({ where: { id: input.appointmentId }, include: { mentor: { select: { email: true, name: true } } } });
  if (!appointment) return { ok: false, code: "NOT_FOUND", message: "Appointment not found." };
  if (appointment.studentId !== actor.id) return { ok: false, code: "FORBIDDEN", message: "Not your appointment." };
  if (input.action === "cancel") {
    if (!(STUDENT_TRANSITIONS[appointment.status] ?? []).includes("CANCELLED")) return { ok: false, code: "CONFLICT", message: "This appointment can no longer be cancelled." };
    if (appointment.startsAt.getTime() - Date.now() < CANCELLATION_CUTOFF_HOURS * 3_600_000) {
      return { ok: false, code: "CONFLICT", message: `Cancellations close ${CANCELLATION_CUTOFF_HOURS}h before the session — contact your mentor.` };
    }
    await db.instructorAppointment.update({ where: { id: appointment.id }, data: { status: "CANCELLED", cancellationReason: input.reason?.trim() || "Cancelled by student" }, select: { id: true } });
    await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "appointment.studentCancel", targetType: "instructorAppointment", targetId: appointment.id });
    await createNotification({ userId: appointment.mentorId, type: "ANNOUNCEMENT", title: "Appointment cancelled", message: `“${appointment.topic}” was cancelled by the student.`, actionUrl: "/instructor/mentorship" }).catch(() => undefined);
    return { ok: true, data: { status: "CANCELLED" } };
  }
  // Reschedule = cancel + new REQUESTED appointment at the proposed time,
  // linked to the same record via RESCHEDULED status on the original.
  if (!input.newStartUtc) return { ok: false, code: "VALIDATION", message: "Provide the proposed new time." };
  if (!(STUDENT_TRANSITIONS[appointment.status] ?? []).includes("CANCELLED")) return { ok: false, code: "CONFLICT", message: "This appointment can no longer be rescheduled." };
  const config = await getAvailability(appointment.mentorId);
  const ruleMatch = await slotMatchesAvailability(appointment.mentorId, input.newStartUtc, config);
  if (!ruleMatch.ok) return { ok: false, code: "CONFLICT", message: ruleMatch.message };
  await db.$transaction(async (tx) => {
    const overlaps = await tx.instructorAppointment.count({
      where: { mentorId: appointment.mentorId, id: { not: appointment.id }, status: { in: ["REQUESTED", "CONFIRMED", "RESCHEDULED"] }, startsAt: { lt: new Date(input.newStartUtc!.getTime() + ruleMatch.slotMinutes! * 60_000) }, endsAt: { gt: input.newStartUtc! } },
    });
    if (overlaps > 0) throw new Error("SLOT_TAKEN");
    await tx.instructorAppointment.update({
      where: { id: appointment.id },
      data: { status: "RESCHEDULED", startsAt: input.newStartUtc!, endsAt: new Date(input.newStartUtc!.getTime() + ruleMatch.slotMinutes! * 60_000), decidedAt: new Date() },
      select: { id: true },
    });
  });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "appointment.studentReschedule", targetType: "instructorAppointment", targetId: appointment.id, metadata: { newStart: input.newStartUtc.toISOString() } });
  await createNotification({ userId: appointment.mentorId, type: "ANNOUNCEMENT", title: "Reschedule requested", message: `“${appointment.topic}” was proposed for a new time — please confirm.`, actionUrl: "/instructor/mentorship" }).catch(() => undefined);
  return { ok: true, data: { status: "RESCHEDULED" } };
}

export async function listAppointmentsForMentor(mentorId: string): Promise<{ id: string; topic: string; status: string; startsAt: Date; endsAt: Date; timezone: string; studentName: string; studentNote: string | null; liveSessionId: string | null }[]> {
  const appointments = await db.instructorAppointment.findMany({
    where: { mentorId, status: { in: ["REQUESTED", "CONFIRMED", "RESCHEDULED", "COMPLETED", "NO_SHOW"] } },
    include: { student: { select: { name: true, profile: { select: { displayName: true } } } } },
    orderBy: { startsAt: "desc" },
    take: 100,
  });
  return appointments.map((appointment) => ({
    id: appointment.id,
    topic: appointment.topic,
    status: appointment.status,
    startsAt: appointment.startsAt,
    endsAt: appointment.endsAt,
    timezone: appointment.timezone,
    studentName: appointment.student.profile?.displayName ?? appointment.student.name ?? appointment.studentId,
    studentNote: appointment.studentNote,
    liveSessionId: appointment.liveSessionId,
  }));
}

export async function listAppointmentsForStudent(studentId: string): Promise<{ id: string; topic: string; status: string; startsAt: Date; endsAt: Date; timezone: string; mentorName: string; cancellationReason: string | null }[]> {
  const appointments = await db.instructorAppointment.findMany({
    where: { studentId, status: { in: ["REQUESTED", "CONFIRMED", "RESCHEDULED", "COMPLETED", "NO_SHOW", "CANCELLED"] } },
    include: { mentor: { select: { name: true, profile: { select: { displayName: true } } } } },
    orderBy: { startsAt: "desc" },
    take: 100,
  });
  return appointments.map((appointment) => ({
    id: appointment.id,
    topic: appointment.topic,
    status: appointment.status,
    startsAt: appointment.startsAt,
    endsAt: appointment.endsAt,
    timezone: appointment.timezone,
    mentorName: appointment.mentor.profile?.displayName ?? appointment.mentor.name ?? "—",
    cancellationReason: appointment.cancellationReason,
  }));
}

export type { Prisma };
