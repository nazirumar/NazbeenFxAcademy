import "server-only";
import { db } from "@/lib/db";
import { hasPermission } from "@/modules/auth/roles";
import { resolveCourseAccess } from "@/modules/courses/access";
import { hasEntitlement } from "@/modules/billing/entitlements";
import { deriveSessionState } from "@/modules/live/lifecycle";
import type { SessionUser } from "@/types/auth";
import type { LiveSession, LiveSessionVisibility } from "@prisma/client";

/**
 * Live session access rules (Phase 11) — the security core.
 *
 * - DRAFT/CANCELLED sessions are staff-only (CANCELLED stays visible to
 *   registered students for information, with registrations closed).
 * - Visibility gates: PUBLIC (any member), MEMBERS (any active member — same
 *   as PUBLIC for authenticated users), PAID_MEMBERS (LIVE_CLASSES_ACCESS
 *   entitlement via the Phase 05 engine), COURSE_ENROLLED (linked course
 *   access via Phase 04 resolvers), PRIVATE (assigned staff + admins).
 * - Every check re-runs on the server for detail pages, registration, join,
 *   resources, replays and attendance — never from browser parameters.
 */

export type StaffRole = "INSTRUCTOR" | "MODERATOR" | "ADMIN" | "SUPER_ADMIN";

export function userIsStaff(user: SessionUser | null | undefined): boolean {
  if (!user) return false;
  return (["INSTRUCTOR", "MODERATOR", "ADMIN", "SUPER_ADMIN"] as StaffRole[]).includes(user.role as StaffRole);
}

export function userCanManageLive(user: SessionUser | null | undefined): boolean {
  if (!user) return false;
  return hasPermission(user as never, "live:manage");
}

/** Session list/detail projection with only the fields access checks need. */
export type AccessSession = Pick<
  LiveSession,
  "id" | "status" | "visibility" | "startsAt" | "endsAt" | "joinWindowMinutes" | "courseId" | "createdById"
>;

export type AccessOutcome =
  | { allowed: true }
  | { allowed: false; reason: "NOT_FOUND" | "DRAFT" | "STAFF_ONLY" | "PAID_MEMBERSHIP" | "COURSE_REQUIRED" | "PRIVATE" };

/** Whether the viewer may SEE the session (list + detail page). */
export async function canViewSession(
  user: SessionUser,
  session: AccessSession,
): Promise<AccessOutcome> {
  const staff = userCanManageLive(user) || user.role === "MODERATOR";
  if (session.status === "DRAFT" && !staff) return { allowed: false, reason: "DRAFT" };
  if (session.visibility === "PRIVATE" && !staff && !user.role.includes("ADMIN")) {
    // Assigned instructors may view their own private sessions.
    const assigned = await db.liveSessionInstructor.findFirst({
      where: { sessionId: session.id, userId: user.id },
      select: { id: true },
    });
    if (!assigned) return { allowed: false, reason: "PRIVATE" };
  }
  if (session.visibility === "PAID_MEMBERS" && !staff) {
    if (!(await hasEntitlement(user.id, "LIVE_CLASSES_ACCESS"))) {
      return { allowed: false, reason: "PAID_MEMBERSHIP" };
    }
  }
  if (session.visibility === "COURSE_ENROLLED" && session.courseId && !staff) {
    const access = await resolveCourseAccess(user, session.courseId);
    if (!access.allowed) return { allowed: false, reason: "COURSE_REQUIRED" };
  }
  return { allowed: true };
}

/** Whether the viewer may REGISTER (visibility + lifecycle + deadline). */
export async function canRegisterSession(
  user: SessionUser,
  session: AccessSession & { registrationDeadline: Date | null },
): Promise<AccessOutcome> {
  const view = await canViewSession(user, session);
  if (!view.allowed) return view;
  const state = deriveSessionState(session, new Date());
  if (!state.registrationOpen) return { allowed: false, reason: "STAFF_ONLY" }; // reused as "registration closed"
  if (session.registrationDeadline && session.registrationDeadline.getTime() < Date.now()) {
    return { allowed: false, reason: "STAFF_ONLY" };
  }
  return { allowed: true };
}

/**
 * Whether the viewer may access session-attached artifacts (meeting join,
 * resources marked session-only, replay with SESSION_ACCESS): registered/
 * attended participants, assigned staff, admins. Visibility gates still
 * apply first.
 */
export async function canAccessSessionContent(
  user: SessionUser,
  session: AccessSession,
): Promise<AccessOutcome> {
  const view = await canViewSession(user, session);
  if (!view.allowed) return view;
  const staff =
    userCanManageLive(user) && ((await isSessionInstructor(session.id, user.id)) || session.createdById === user.id || user.role === "ADMIN" || user.role === "SUPER_ADMIN");
  if (staff) return { allowed: true };
  const registration = await db.liveSessionRegistration.findUnique({
    where: { sessionId_userId: { sessionId: session.id, userId: user.id } },
    select: { status: true },
  });
  if (registration && ["REGISTERED", "ATTENDED", "WAITLISTED", "ABSENT"].includes(registration.status)) {
    return { allowed: true };
  }
  return { allowed: false, reason: "STAFF_ONLY" };
}

export async function isSessionInstructor(sessionId: string, userId: string): Promise<boolean> {
  const row = await db.liveSessionInstructor.findUnique({
    where: { sessionId_userId: { sessionId, userId } },
    select: { id: true },
  });
  return row !== null;
}

/** Instructors manage only their sessions; admins manage everything. */
export async function canManageSession(user: SessionUser, session: { id: string; createdById: string | null }): Promise<boolean> {
  if (user.role === "ADMIN" || user.role === "SUPER_ADMIN") return true;
  if (!userCanManageLive(user)) return false;
  if (session.createdById === user.id) return true;
  return isSessionInstructor(session.id, user.id);
}

export const VISIBILITY_OPTIONS: { value: LiveSessionVisibility; label: string; description: string }[] = [
  { value: "PUBLIC", label: "Public", description: "Every signed-in member can see and register." },
  { value: "MEMBERS", label: "Registered users", description: "Any active academy account." },
  { value: "PAID_MEMBERS", label: "Paid membership required", description: "Requires an active paid membership (LIVE_CLASSES_ACCESS)." },
  { value: "COURSE_ENROLLED", label: "Course enrolled students", description: "Only students enrolled in the linked course." },
  { value: "PRIVATE", label: "Private", description: "Assigned staff and admins only." },
];

export function visibilityDeniedMessage(reason: Exclude<AccessOutcome, { allowed: true }>["reason"]): string {
  switch (reason) {
    case "PAID_MEMBERSHIP": return "This session requires an active paid membership.";
    case "COURSE_REQUIRED": return "Enroll in the linked course to access this session.";
    case "PRIVATE": return "This session is private.";
    case "DRAFT": return "This session is not published yet.";
    case "STAFF_ONLY": return "Registration is closed for this session.";
    default: return "You do not have access to this session.";
  }
}
