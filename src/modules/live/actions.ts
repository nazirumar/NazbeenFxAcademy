"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { fail, ok, type ApiResult } from "@/types/api";
import { userCanManageLive, canManageSession } from "@/modules/live/access";
import { transitionSession, type SessionInput } from "@/modules/live/sessions";
import {
  registerForSession, cancelRegistration, promoteWaitlist,
} from "@/modules/live/registration";
import {
  markAttendance, checkinWithCode, issueCheckinCode,
} from "@/modules/live/attendance";
import { submitFeedback } from "@/modules/live/feedback";
import { removeResource, upsertRecording } from "@/modules/live/materials";
import { createSessionDiscussion } from "@/modules/live/community";
import type {
  LiveAttendanceStatus, LiveReplayAccess, LiveReplayStatus, LiveSessionStatus, LiveSessionType, LiveSessionVisibility,
} from "@prisma/client";

/**
 * Live learning server actions (Phase 11). Identity from the session only;
 * every mutation re-checks authorization in the service layer; rate limits
 * apply per action class; lifecycle transitions validate server-side.
 */

const sessionFormSchema = z.object({
  title: z.string().trim().min(5).max(140),
  summary: z.string().trim().min(10).max(280),
  description: z.string().trim().min(20).max(8000),
  type: z.enum(["LIVE_CLASS", "WEBINAR", "WORKSHOP", "QA_SESSION", "MENTORSHIP", "STRATEGY_REVIEW", "COURSE_LIVE", "COMMUNITY_SESSION"] as [LiveSessionType, ...LiveSessionType[]]),
  categoryId: z.string().optional().nullable(),
  startsAt: z.string(),
  endsAt: z.string(),
  timezone: z.string().min(1),
  capacity: z.number().int().min(1).max(100000).optional().nullable(),
  waitlistEnabled: z.boolean().optional(),
  registrationDeadline: z.string().optional().nullable(),
  visibility: z.enum(["PUBLIC", "MEMBERS", "PAID_MEMBERS", "COURSE_ENROLLED", "PRIVATE"] as [LiveSessionVisibility, ...LiveSessionVisibility[]]),
  joinWindowMinutes: z.number().int().min(0).max(120).optional(),
  featured: z.boolean().optional(),
  providerId: z.string().optional().nullable(),
  meetingUrl: z.string().optional().nullable(),
  meetingInstructions: z.string().max(500).optional().nullable(),
  courseId: z.string().optional().nullable(),
  lessonId: z.string().optional().nullable(),
  instructorIds: z.array(z.string()).max(10).optional(),
});

function parseSessionForm(input: Record<string, unknown>): { ok: true; value: SessionInput } | { ok: false; message: string } {
  const parsed = sessionFormSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the session fields." };
  }
  const startsAt = new Date(parsed.data.startsAt);
  const endsAt = new Date(parsed.data.endsAt);
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
    return { ok: false, message: "Invalid start or end time." };
  }
  const deadline = parsed.data.registrationDeadline ? new Date(parsed.data.registrationDeadline) : null;
  if (deadline && Number.isNaN(deadline.getTime())) {
    return { ok: false, message: "Invalid registration deadline." };
  }
  return {
    ok: true,
    value: {
      title: parsed.data.title,
      summary: parsed.data.summary,
      description: parsed.data.description,
      type: parsed.data.type,
      categoryId: parsed.data.categoryId || null,
      startsAt,
      endsAt,
      timezone: parsed.data.timezone,
      capacity: parsed.data.capacity ?? null,
      waitlistEnabled: parsed.data.waitlistEnabled ?? false,
      registrationDeadline: deadline,
      visibility: parsed.data.visibility,
      joinWindowMinutes: parsed.data.joinWindowMinutes ?? 15,
      featured: parsed.data.featured ?? false,
      providerId: parsed.data.providerId || null,
      meetingUrl: parsed.data.meetingUrl || null,
      meetingInstructions: parsed.data.meetingInstructions || null,
      courseId: parsed.data.courseId || null,
      lessonId: parsed.data.lessonId || null,
      instructorIds: parsed.data.instructorIds ?? [],
    },
  };
}

// --- Instructor/admin: session management ------------------------------------

export async function createSessionAction(input: Record<string, unknown>): Promise<ApiResult<{ id: string; slug: string }>> {
  const user = await requireAuthenticatedUser("/instructor/live/new");
  const limiter = await rateLimit(`live:mutate:${user.id}`, API_RATE_LIMITS.liveMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many changes this hour — try again later.");
  if (!userCanManageLive(user)) return fail("FORBIDDEN", "Instructor access required.");
  const parsed = parseSessionForm(input);
  if (!parsed.ok) return fail("VALIDATION", parsed.message);
  const { createSession } = await import("@/modules/live/sessions");
  const result = await createSession(user, parsed.value);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/instructor/live");
  revalidatePath("/dashboard/live");
  return ok(result.data);
}

export async function updateSessionAction(input: { id: string } & Record<string, unknown>): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/instructor/live");
  const limiter = await rateLimit(`live:mutate:${user.id}`, API_RATE_LIMITS.liveMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many changes this hour — try again later.");
  const { updateSession } = await import("@/modules/live/sessions");
  const parsed = parseSessionForm({ ...input });
  if (!parsed.ok) return fail("VALIDATION", parsed.message);
  const result = await updateSession(user, { ...parsed.value, id: input.id });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  const session = await import("@/lib/db").then(({ db }) => db.liveSession.findUnique({ where: { id: input.id }, select: { slug: true } }));
  if (session) revalidatePath(`/dashboard/live/${session.slug}`);
  revalidatePath("/instructor/live");
  return ok(result.data);
}

export async function transitionSessionAction(input: {
  sessionId: string;
  to: LiveSessionStatus;
  reason?: string;
  newStartsAt?: string;
  newEndsAt?: string;
}): Promise<ApiResult<{ id: string; status: string }>> {
  const user = await requireAuthenticatedUser("/instructor/live");
  const limiter = await rateLimit(`live:mutate:${user.id}`, API_RATE_LIMITS.liveMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many changes this hour — try again later.");
  const result = await transitionSession(user, input.sessionId, input.to, {
    ...(input.reason ? { reason: input.reason } : {}),
    ...(input.newStartsAt ? { newStartsAt: new Date(input.newStartsAt) } : {}),
    ...(input.newEndsAt ? { newEndsAt: new Date(input.newEndsAt) } : {}),
  });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/instructor/live");
  revalidatePath("/dashboard/live");
  revalidatePath("/admin/live");
  return ok({ id: result.data.id, status: result.data.status });
}

export async function duplicateSessionAction(sessionId: string): Promise<ApiResult<{ id: string; slug: string }>> {
  const user = await requireAuthenticatedUser("/instructor/live");
  const { duplicateSession } = await import("@/modules/live/sessions");
  const result = await duplicateSession(user, sessionId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/instructor/live");
  return ok(result.data);
}

export async function deleteSessionDraftAction(sessionId: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/instructor/live");
  const { deleteSessionDraft } = await import("@/modules/live/sessions");
  const result = await deleteSessionDraft(user, sessionId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/instructor/live");
  return ok(result.data);
}

// --- Student: registration ----------------------------------------------------

export async function registerForSessionAction(sessionId: string): Promise<ApiResult<{ status: string; position: number | null }>> {
  const user = await requireAuthenticatedUser("/dashboard/live");
  const limiter = await rateLimit(`live:register:${user.id}`, API_RATE_LIMITS.liveRegister);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many registration attempts — try again later.");
  const result = await registerForSession(user, sessionId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/dashboard/live");
  return ok({ status: result.data.status, position: result.data.position });
}

export async function cancelRegistrationAction(sessionId: string): Promise<ApiResult<{ cancelled: boolean }>> {
  const user = await requireAuthenticatedUser("/dashboard/live");
  const limiter = await rateLimit(`live:register:${user.id}`, API_RATE_LIMITS.liveRegister);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many changes — try again later.");
  const result = await cancelRegistration(user, sessionId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/dashboard/live");
  return ok(result.data);
}

// --- Instructor/admin: attendance ----------------------------------------------

export async function markAttendanceAction(input: {
  sessionId: string;
  userId: string;
  status: LiveAttendanceStatus;
  notes?: string;
}): Promise<ApiResult<{ id: string; corrected: boolean }>> {
  const actor = await requireAuthenticatedUser("/instructor/live");
  const limiter = await rateLimit(`live:mutate:${actor.id}`, API_RATE_LIMITS.liveMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many changes this hour — try again later.");
  const result = await markAttendance(actor, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath(`/instructor/live/${input.sessionId}/attendance`);
  return ok(result.data);
}

export async function checkinAction(input: { sessionId: string; code: string }): Promise<ApiResult<{ status: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/live");
  const limiter = await rateLimit(`live:checkin:${user.id}`, API_RATE_LIMITS.liveJoin);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many check-in attempts — try again later.");
  const result = await checkinWithCode(user, input.sessionId, input.code);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/dashboard/live/my-sessions");
  return ok({ status: result.data.status });
}

export async function issueCheckinCodeAction(sessionId: string): Promise<ApiResult<{ code: string }>> {
  const actor = await requireAuthenticatedUser("/instructor/live");
  const limiter = await rateLimit(`live:mutate:${actor.id}`, API_RATE_LIMITS.liveMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many changes this hour — try again later.");
  const result = await issueCheckinCode(actor, sessionId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath(`/instructor/live/${sessionId}/attendance`);
  return ok(result.data);
}

// --- Instructor/admin: materials -----------------------------------------------

export async function removeResourceAction(input: { resourceId: string; sessionId: string }): Promise<ApiResult<{ id: string }>> {
  const actor = await requireAuthenticatedUser("/instructor/live");
  const result = await removeResource(actor, input.resourceId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath(`/instructor/live/${input.sessionId}/resources`);
  return ok(result.data);
}

export async function upsertRecordingAction(input: {
  sessionId: string;
  title: string;
  description?: string | null;
  provider?: string | null;
  url?: string | null;
  status: LiveReplayStatus;
  accessLevel: LiveReplayAccess;
}): Promise<ApiResult<{ id: string }>> {
  const actor = await requireAuthenticatedUser("/instructor/live");
  const limiter = await rateLimit(`live:mutate:${actor.id}`, API_RATE_LIMITS.liveMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many changes this hour — try again later.");
  const result = await upsertRecording(actor, {
    sessionId: input.sessionId,
    title: input.title,
    description: input.description ?? null,
    provider: input.provider ?? null,
    url: input.url ?? null,
    status: input.status,
    accessLevel: input.accessLevel,
  });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath(`/instructor/live/${input.sessionId}/resources`);
  revalidatePath("/dashboard/live/replays");
  return ok(result.data);
}

export async function createSessionDiscussionAction(input: {
  sessionId: string;
  spaceId: string;
  title?: string;
}): Promise<ApiResult<{ threadId: string }>> {
  const actor = await requireAuthenticatedUser("/instructor/live");
  const result = await createSessionDiscussion(actor, { sessionId: input.sessionId, spaceId: input.spaceId, title: input.title });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  return ok(result.data);
}

// --- Student: feedback ----------------------------------------------------------

const feedbackSchema = z.object({
  sessionId: z.string(),
  overall: z.number().int().min(1).max(5),
  clarity: z.number().int().min(1).max(5).optional().nullable(),
  instructorRating: z.number().int().min(1).max(5).optional().nullable(),
  suggestion: z.string().trim().max(1000).optional().nullable(),
});

export async function submitFeedbackAction(input: z.infer<typeof feedbackSchema>): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/live");
  const limiter = await rateLimit(`live:feedback:${user.id}`, API_RATE_LIMITS.liveFeedback);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many submissions — try again later.");
  const parsed = feedbackSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION", "Feedback needs a 1-5 overall rating.");
  const result = await submitFeedback(user, {
    sessionId: parsed.data.sessionId,
    overall: parsed.data.overall,
    clarity: parsed.data.clarity ?? null,
    instructorRating: parsed.data.instructorRating ?? null,
    suggestion: parsed.data.suggestion ?? null,
  });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/dashboard/live");
  return ok(result.data);
}

// --- Admin: waitlist management ---------------------------------------------------

export async function promoteWaitlistAction(sessionId: string): Promise<ApiResult<{ promoted: boolean }>> {
  const actor = await requireAuthenticatedUser("/admin/live");
  const result = await promoteWaitlist(actor, sessionId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/live/registrations");
  return ok({ promoted: result.data.promotedUserId !== null });
}

/** Guard helper reused by instructor pages: 404-style failure for non-managers. */
export async function assertSessionManager(sessionId: string): Promise<{ allowed: boolean }> {
  const user = await requireAuthenticatedUser("/instructor/live");
  const session = await import("@/lib/db").then(({ db }) => db.liveSession.findUnique({ where: { id: sessionId }, select: { id: true, createdById: true } }));
  if (!session) return { allowed: false };
  return { allowed: await canManageSession(user, session) };
}
