import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { renderCommunityMarkdown, markdownToPlainText } from "@/modules/community/markdown";
import { canManageSession, canViewSession, userCanManageLive } from "@/modules/live/access";
import { canTransition, deriveSessionState } from "@/modules/live/lifecycle";
import { isValidTimezone } from "@/modules/live/time";
import type { SessionUser } from "@/types/auth";
import type {
  LiveSession, LiveSessionStatus, LiveSessionType, LiveSessionVisibility, Prisma,
} from "@prisma/client";

/**
 * Live session service (Phase 11): CRUD, lifecycle transitions, duplicate,
 * search/list. All state changes are validated server-side, audited in the
 * session audit log, and privileged ones mirrored to the platform audit log.
 */

export type LiveResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT"; message: string };

export const SESSION_PAGE_SIZE = 12;
export const MAX_SUMMARY = 280;
export const MAX_DESCRIPTION = 8000;

export interface SessionInput {
  title: string;
  summary: string;
  description: string;
  type: LiveSessionType;
  categoryId?: string | null;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  capacity?: number | null;
  waitlistEnabled?: boolean;
  registrationDeadline?: Date | null;
  visibility: LiveSessionVisibility;
  joinWindowMinutes?: number;
  featured?: boolean;
  providerId?: string | null;
  meetingUrl?: string | null;
  meetingInstructions?: string | null;
  courseId?: string | null;
  lessonId?: string | null;
  instructorIds?: string[];
}

function validateWindow(input: SessionInput, now: Date): string | null {
  if (input.title.trim().length < 5 || input.title.trim().length > 140) {
    return "Title must be 5-140 characters.";
  }
  if (input.summary.trim().length < 10 || input.summary.trim().length > MAX_SUMMARY) {
    return `Summary must be 10-${MAX_SUMMARY} characters.`;
  }
  if (input.description.trim().length < 20 || input.description.trim().length > MAX_DESCRIPTION) {
    return "Description must be 20-8000 characters.";
  }
  if (!isValidTimezone(input.timezone)) return "Unknown timezone.";
  if (Number.isNaN(input.startsAt.getTime()) || Number.isNaN(input.endsAt.getTime())) {
    return "Invalid dates.";
  }
  if (input.endsAt.getTime() <= input.startsAt.getTime()) {
    return "The end time must be after the start time.";
  }
  if (input.endsAt.getTime() - input.startsAt.getTime() > 24 * 60 * 60_000) {
    return "Sessions cannot exceed 24 hours.";
  }
  if (input.capacity !== null && input.capacity !== undefined) {
    if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 100_000) {
      return "Capacity must be a positive integer.";
    }
  }
  if (input.registrationDeadline && input.registrationDeadline.getTime() > input.startsAt.getTime()) {
    return "The registration deadline cannot be after the session starts.";
  }
  if (input.joinWindowMinutes !== undefined) {
    if (!Number.isInteger(input.joinWindowMinutes) || input.joinWindowMinutes < 0 || input.joinWindowMinutes > 120) {
      return "Join window must be 0-120 minutes before the start.";
    }
  }
  if (input.endsAt.getTime() < now.getTime() && (input.capacity ?? 0) > 0 && input.visibility !== "PRIVATE") {
    // Sessions in the past are still creatable (records/backfill) — no extra rule needed.
    return null;
  }
  return null;
}

async function assertRelations(input: SessionInput): Promise<string | null> {
  if (input.categoryId) {
    const category = await db.liveSessionCategory.findUnique({ where: { id: input.categoryId }, select: { id: true } });
    if (!category) return "Category not found.";
  }
  if (input.providerId) {
    const provider = await db.liveSessionProvider.findUnique({ where: { id: input.providerId }, select: { id: true, enabled: true } });
    if (!provider || !provider.enabled) return "Meeting provider not available.";
  }
  if (input.courseId) {
    const course = await db.course.findUnique({ where: { id: input.courseId }, select: { id: true } });
    if (!course) return "Course not found.";
  }
  if (input.lessonId) {
    const lesson = await db.lesson.findUnique({ where: { id: input.lessonId }, select: { id: true, courseId: true } });
    if (!lesson) return "Lesson not found.";
    if (input.courseId && lesson.courseId !== input.courseId) {
      return "The lesson does not belong to the linked course.";
    }
    if (!input.courseId) input.courseId = lesson.courseId;
  }
  if (input.instructorIds && input.instructorIds.length > 0) {
    const users = await db.user.findMany({ where: { id: { in: input.instructorIds } }, select: { id: true, role: true } });
    const eligible = users.filter((user) => ["INSTRUCTOR", "MODERATOR", "ADMIN", "SUPER_ADMIN", "MENTOR"].includes(user.role));
    if (eligible.length !== new Set(input.instructorIds).size) {
      return "One or more instructors are not eligible staff members.";
    }
  }
  return null;
}

function sessionData(input: SessionInput): Omit<Prisma.LiveSessionUncheckedCreateInput, "slug" | "status" | "createdById"> {
  return {
    title: input.title.trim(),
    summary: input.summary.trim(),
    descriptionMd: input.description.trim(),
    descriptionHtml: renderCommunityMarkdown(input.description),
    descriptionPlain: markdownToPlainText(input.description),
    type: input.type,
    categoryId: input.categoryId ?? null,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    timezone: input.timezone,
    capacity: input.capacity ?? null,
    waitlistEnabled: input.waitlistEnabled ?? false,
    registrationDeadline: input.registrationDeadline ?? null,
    visibility: input.visibility,
    joinWindowMinutes: input.joinWindowMinutes ?? 15,
    featured: input.featured ?? false,
    providerId: input.providerId ?? null,
    meetingUrl: input.meetingUrl?.trim() || null,
    meetingInstructions: input.meetingInstructions?.trim() || null,
    courseId: input.courseId ?? null,
    lessonId: input.lessonId ?? null,
  };
}

export function slugifySessionTitle(title: string): string {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);
  return `${base || "session"}`;
}

async function uniqueSlug(base: string): Promise<string> {
  let candidate = base;
  let suffix = 2;
  // Bounded loop — collision space is huge with the timestamp suffix fallback.
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const clash = await db.liveSession.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!clash) return candidate;
    candidate = `${base}-${suffix}`;
    suffix += 1;
    if (suffix === 12) candidate = `${base}-${Date.now().toString(36)}`;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export async function createSession(
  actor: SessionUser,
  input: SessionInput,
): Promise<LiveResult<{ id: string; slug: string }>> {
  if (!userCanManageLive(actor)) return { ok: false, code: "FORBIDDEN", message: "Instructor access required." };
  const now = new Date();
  const problem = validateWindow(input, now) ?? (await assertRelations(input));
  if (problem) return { ok: false, code: "VALIDATION", message: problem };

  const slug = await uniqueSlug(slugifySessionTitle(input.title));
  const session = await db.liveSession.create({
    data: {
      ...sessionData(input),
      slug,
      status: "DRAFT",
      createdById: actor.id,
      instructors: {
        create: (input.instructorIds ?? []).map((userId) => ({ userId, role: "LEAD" as const })),
      },
    },
    select: { id: true, slug: true },
  });
  await writeSessionAudit({ sessionId: session.id, actorId: actor.id, actorEmail: actor.email, action: "session.create", targetType: "liveSession", targetId: session.id, metadata: { title: session.slug } });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "live.session.create", targetType: "liveSession", targetId: session.id });
  return { ok: true, data: session };
}

export interface SessionUpdateInput extends Partial<SessionInput> {
  id: string;
}

export async function updateSession(actor: SessionUser, input: SessionUpdateInput): Promise<LiveResult<{ id: string }>> {
  const session = await db.liveSession.findUnique({ where: { id: input.id }, include: { instructors: { select: { userId: true } } } });
  if (!session) return { ok: false, code: "NOT_FOUND", message: "Session not found." };
  if (!(await canManageSession(actor, session))) {
    return { ok: false, code: "FORBIDDEN", message: "You can only manage sessions you are assigned to." };
  }

  const merged: SessionInput = {
    title: input.title ?? session.title,
    summary: input.summary ?? session.summary,
    description: input.description ?? session.descriptionMd,
    type: input.type ?? session.type,
    categoryId: input.categoryId !== undefined ? input.categoryId : session.categoryId,
    startsAt: input.startsAt ?? session.startsAt,
    endsAt: input.endsAt ?? session.endsAt,
    timezone: input.timezone ?? session.timezone,
    capacity: input.capacity !== undefined ? input.capacity : session.capacity,
    waitlistEnabled: input.waitlistEnabled ?? session.waitlistEnabled,
    registrationDeadline: input.registrationDeadline !== undefined ? input.registrationDeadline : session.registrationDeadline,
    visibility: input.visibility ?? session.visibility,
    joinWindowMinutes: input.joinWindowMinutes ?? session.joinWindowMinutes,
    featured: input.featured ?? session.featured,
    providerId: input.providerId !== undefined ? input.providerId : session.providerId,
    meetingUrl: input.meetingUrl !== undefined ? input.meetingUrl : session.meetingUrl,
    meetingInstructions: input.meetingInstructions !== undefined ? input.meetingInstructions : session.meetingInstructions,
    courseId: input.courseId !== undefined ? input.courseId : session.courseId,
    lessonId: input.lessonId !== undefined ? input.lessonId : session.lessonId,
    instructorIds: input.instructorIds,
  };

  const problem = validateWindow(merged, new Date()) ?? (await assertRelations(merged));
  if (problem) return { ok: false, code: "VALIDATION", message: problem };

  // Capacity can only be raised above the current registration count.
  if (merged.capacity !== null && merged.capacity !== undefined && merged.capacity < session.registrationCount) {
    return { ok: false, code: "VALIDATION", message: `Capacity cannot be lower than the current registration count (${session.registrationCount}).` };
  }

  const data: Prisma.LiveSessionUncheckedUpdateInput = {
    title: merged.title.trim(),
    summary: merged.summary.trim(),
    descriptionMd: merged.description.trim(),
    descriptionHtml: renderCommunityMarkdown(merged.description),
    descriptionPlain: markdownToPlainText(merged.description),
    type: merged.type,
    categoryId: merged.categoryId,
    startsAt: merged.startsAt,
    endsAt: merged.endsAt,
    timezone: merged.timezone,
    capacity: merged.capacity,
    waitlistEnabled: merged.waitlistEnabled ?? false,
    registrationDeadline: merged.registrationDeadline,
    visibility: merged.visibility,
    joinWindowMinutes: merged.joinWindowMinutes ?? 15,
    featured: merged.featured ?? false,
    providerId: merged.providerId,
    meetingUrl: merged.meetingUrl?.trim() || null,
    meetingInstructions: merged.meetingInstructions?.trim() || null,
    courseId: merged.courseId,
    lessonId: merged.lessonId,
  };

  const rescheduled = merged.startsAt.getTime() !== session.startsAt.getTime();

  await db.$transaction(async (tx) => {
    await tx.liveSession.update({ where: { id: session.id }, data });
    if (input.instructorIds !== undefined) {
      await tx.liveSessionInstructor.deleteMany({ where: { sessionId: session.id } });
      if (input.instructorIds.length > 0) {
        await tx.liveSessionInstructor.createMany({
          data: input.instructorIds.map((userId) => ({ sessionId: session.id, userId, role: "LEAD" as const })),
        });
      }
    }
  });

  await writeSessionAudit({
    sessionId: session.id, actorId: actor.id, actorEmail: actor.email,
    action: rescheduled ? "session.reschedule" : "session.update",
    targetType: "liveSession", targetId: session.id,
    metadata: rescheduled ? ({ from: session.startsAt.toISOString(), to: merged.startsAt.toISOString() } as Prisma.InputJsonValue) : undefined,
  });
  if (rescheduled) {
    await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "live.session.reschedule", targetType: "liveSession", targetId: session.id, metadata: { startsAt: merged.startsAt.toISOString() } });
    // Editor-driven reschedules keep reminder jobs in sync and inform registrants.
    const { notifyReschedule } = await import("@/modules/live/reminders");
    await notifyReschedule(session.id, merged.startsAt);
  }
  return { ok: true, data: { id: session.id } };
}

export interface TransitionResult {
  id: string;
  status: LiveSessionStatus;
}

/**
 * Applies a lifecycle transition. Registrants are notified for schedule-
 * affecting transitions (cancel/postpone/publish-after-draft reinstatement),
 * pending reminders for cancelled/postponed sessions are skipped.
 */
export async function transitionSession(
  actor: SessionUser,
  sessionId: string,
  to: LiveSessionStatus,
  options: { reason?: string; newStartsAt?: Date; newEndsAt?: Date } = {},
): Promise<LiveResult<TransitionResult>> {
  const session = await db.liveSession.findUnique({
    where: { id: sessionId },
    include: { instructors: { select: { userId: true } } },
  });
  if (!session) return { ok: false, code: "NOT_FOUND", message: "Session not found." };
  if (!(await canManageSession(actor, session))) {
    return { ok: false, code: "FORBIDDEN", message: "You can only manage sessions you are assigned to." };
  }
  if (!canTransition(session.status, to)) {
    return { ok: false, code: "CONFLICT", message: `Cannot move a ${session.status.toLowerCase()} session to ${to.toLowerCase()}.` };
  }

  let startsAt = session.startsAt;
  let endsAt = session.endsAt;
  if (to === "PUBLISHED" || to === "SCHEDULED") {
    // Reinstating after postpone/cancel or scheduling a draft may carry new dates.
    if (options.newStartsAt) startsAt = options.newStartsAt;
    if (options.newEndsAt) endsAt = options.newEndsAt;
    if (endsAt.getTime() <= startsAt.getTime()) {
      return { ok: false, code: "VALIDATION", message: "The end time must be after the start time." };
    }
  }

  const previousStatus = session.status;
  const updated = await db.liveSession.update({
    where: { id: sessionId },
    data: { status: to, startsAt, endsAt },
    select: { id: true, status: true },
  });

  await writeSessionAudit({
    sessionId, actorId: actor.id, actorEmail: actor.email,
    action: `session.${to.toLowerCase()}`, targetType: "liveSession", targetId: sessionId,
    metadata: { from: previousStatus, to, reason: options.reason ?? null, startsAt: startsAt.toISOString() },
  });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: `live.session.${to.toLowerCase()}`, targetType: "liveSession", targetId: sessionId, metadata: { from: previousStatus, reason: options.reason ?? null } });

  // Lifecycle follow-ups.
  const { notifyLifecycleChange } = await import("@/modules/live/reminders");
  await notifyLifecycleChange(session.id, previousStatus, to, startsAt, options.reason);

  return { ok: true, data: { id: updated.id, status: updated.status } };
}

/** Duplicate: copies content fields into a new DRAFT, no registrations. */
export async function duplicateSession(actor: SessionUser, sessionId: string): Promise<LiveResult<{ id: string; slug: string }>> {
  const session = await db.liveSession.findUnique({ where: { id: sessionId }, include: { instructors: { select: { userId: true, role: true } } } });
  if (!session) return { ok: false, code: "NOT_FOUND", message: "Session not found." };
  if (!(await canManageSession(actor, session))) {
    return { ok: false, code: "FORBIDDEN", message: "You can only duplicate sessions you manage." };
  }
  // Shift the window a week later, same weekday/time.
  const weekMs = 7 * 24 * 60 * 60_000;
  const slug = await uniqueSlug(`${slugifySessionTitle(session.title)}-copy`);
  const copy = await db.liveSession.create({
    data: {
      slug,
      title: `${session.title} (copy)`,
      summary: session.summary,
      descriptionMd: session.descriptionMd,
      descriptionHtml: session.descriptionHtml,
      descriptionPlain: session.descriptionPlain,
      type: session.type,
      categoryId: session.categoryId,
      status: "DRAFT",
      startsAt: new Date(session.startsAt.getTime() + weekMs),
      endsAt: new Date(session.endsAt.getTime() + weekMs),
      timezone: session.timezone,
      capacity: session.capacity,
      waitlistEnabled: session.waitlistEnabled,
      visibility: session.visibility,
      joinWindowMinutes: session.joinWindowMinutes,
      providerId: session.providerId,
      meetingUrl: session.meetingUrl,
      meetingInstructions: session.meetingInstructions,
      courseId: session.courseId,
      lessonId: session.lessonId,
      createdById: actor.id,
      instructors: { create: session.instructors.map((row) => ({ userId: row.userId, role: row.role })) },
    },
    select: { id: true, slug: true },
  });
  await writeSessionAudit({ sessionId: copy.id, actorId: actor.id, actorEmail: actor.email, action: "session.duplicate", targetType: "liveSession", targetId: session.id, metadata: { source: sessionId } });
  return { ok: true, data: copy };
}

export async function deleteSessionDraft(actor: SessionUser, sessionId: string): Promise<LiveResult<{ id: string }>> {
  const session = await db.liveSession.findUnique({ where: { id: sessionId }, select: { id: true, status: true, createdById: true } });
  if (!session) return { ok: false, code: "NOT_FOUND", message: "Session not found." };
  if (!(await canManageSession(actor, session))) return { ok: false, code: "FORBIDDEN", message: "Not your session." };
  if (session.status !== "DRAFT") {
    return { ok: false, code: "CONFLICT", message: "Only drafts can be deleted — cancel published sessions instead." };
  }
  await db.liveSession.delete({ where: { id: sessionId } });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "live.session.delete_draft", targetType: "liveSession", targetId: sessionId });
  return { ok: true, data: { id: sessionId } };
}

export interface SessionListFilter {
  status?: LiveSessionStatus;
  type?: LiveSessionType;
  categoryId?: string;
  courseId?: string;
  instructorId?: string;
  query?: string;
  featured?: boolean;
  page?: number;
  sort?: "soonest" | "latest" | "created";
}

const sessionCardInclude = {
  category: { select: { name: true, slug: true } },
  instructors: { select: { user: { select: { id: true, name: true, profile: { select: { displayName: true } } } } } },
  course: { select: { title: true, slug: true } },
  _count: { select: { registrations: { where: { status: { in: ["REGISTERED", "WAITLISTED", "ATTENDED"] } } } } },
} satisfies Prisma.LiveSessionInclude;

export type SessionCard = Prisma.LiveSessionGetPayload<{ include: typeof sessionCardInclude }>;

export async function listPublicSessions(filter: SessionListFilter = {}): Promise<{ items: SessionCard[]; total: number; page: number; pageCount: number }> {
  const where: Prisma.LiveSessionWhereInput = {
    status: { in: ["PUBLISHED", "SCHEDULED", "LIVE", "COMPLETED", "POSTPONED"] },
    ...(filter.type ? { type: filter.type } : {}),
    ...(filter.categoryId ? { categoryId: filter.categoryId } : {}),
    ...(filter.courseId ? { courseId: filter.courseId } : {}),
    ...(filter.instructorId ? { instructors: { some: { userId: filter.instructorId } } } : {}),
    ...(filter.featured ? { featured: true } : {}),
    ...(filter.query ? { OR: [{ title: { contains: filter.query, mode: "insensitive" } }, { summary: { contains: filter.query, mode: "insensitive" } }] } : {}),
    ...(filter.status ? { status: filter.status } : {}),
  };
  const total = await db.liveSession.count({ where });
  const page = Math.max(1, filter.page ?? 1);
  const orderBy: Prisma.LiveSessionOrderByWithRelationInput[] =
    filter.sort === "latest" ? [{ startsAt: "desc" }]
      : filter.sort === "created" ? [{ createdAt: "desc" }]
      : [{ startsAt: "asc" }];
  const items = await db.liveSession.findMany({
    where,
    include: sessionCardInclude,
    orderBy,
    skip: (page - 1) * SESSION_PAGE_SIZE,
    take: SESSION_PAGE_SIZE,
  });
  return { items, total, page, pageCount: Math.max(1, Math.ceil(total / SESSION_PAGE_SIZE)) };
}

export async function getSessionBySlug(actor: SessionUser, slug: string): Promise<
  LiveResult<{ session: LiveSession & { category: { name: string } | null; instructors: { role: string; user: { id: string; name: string | null; profile: { displayName: string | null } | null } }[]; provider: { name: string; kind: string; allowedDomains: string[] } | null; course: { title: string; slug: string } | null; recording: { id: string; title: string; status: string; accessLevel: string; publishedAt: Date | null } | null } }>
> {
  const session = await db.liveSession.findUnique({
    where: { slug },
    include: {
      category: { select: { name: true } },
      instructors: { select: { role: true, user: { select: { id: true, name: true, profile: { select: { displayName: true } } } } } },
      provider: { select: { name: true, kind: true, allowedDomains: true } },
      course: { select: { title: true, slug: true } },
      recording: { select: { id: true, title: true, status: true, accessLevel: true, publishedAt: true } },
    },
  });
  if (!session) return { ok: false, code: "NOT_FOUND", message: "Session not found." };
  const access = await canViewSession(actor, session);
  if (!access.allowed) return { ok: false, code: "FORBIDDEN", message: "You do not have access to this session." };
  return { ok: true, data: { session } };
}

async function writeSessionAudit(input: {
  sessionId: string | null;
  actorId: string;
  actorEmail?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  metadata?: Prisma.InputJsonValue;
}): Promise<void> {
  try {
    await db.liveSessionAuditLog.create({
      data: {
        sessionId: input.sessionId,
        actorId: input.actorId,
        actorEmail: input.actorEmail ?? null,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId ?? null,
        metadata: input.metadata ?? undefined,
      },
    });
  } catch {
    // Audit writes never break the action they observe (same policy as lib/audit).
  }
}

/** Admin overview metrics — all real counts. */
export async function liveOverviewMetrics(): Promise<{
  total: number; upcoming: number; live: number; completed: number; cancelled: number;
  registrations: number; attended: number; replaysAvailable: number;
}> {
  const now = new Date();
  const [total, upcoming, completed, cancelled, registrations, attended, replaysAvailable, liveRows] = await Promise.all([
    db.liveSession.count(),
    db.liveSession.count({ where: { status: { in: ["PUBLISHED", "SCHEDULED"] }, startsAt: { gt: now } } }),
    db.liveSession.count({ where: { status: "COMPLETED" } }),
    db.liveSession.count({ where: { status: "CANCELLED" } }),
    db.liveSessionRegistration.count({ where: { status: { in: ["REGISTERED", "ATTENDED", "WAITLISTED", "ABSENT"] } } }),
    db.liveSessionAttendance.count({ where: { status: { in: ["ATTENDED", "PARTIAL"] } } }),
    db.liveSessionRecording.count({ where: { status: "AVAILABLE" } }),
    db.liveSession.findMany({ where: { status: { in: ["PUBLISHED", "SCHEDULED", "LIVE"] } }, select: { status: true, startsAt: true, endsAt: true, joinWindowMinutes: true } }),
  ]);
  const live = liveRows.filter((row) => deriveSessionState(row, now).effective === "LIVE").length;
  return { total, upcoming, live, completed, cancelled, registrations, attended, replaysAvailable };
}
