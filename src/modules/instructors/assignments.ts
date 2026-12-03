import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { hasPermission } from "@/modules/auth/roles";
import { logger } from "@/lib/logger";
import type { SessionUser } from "@/types/auth";
import { Prisma } from "@prisma/client";
import type { CourseInstructorRole, CourseInstructorStatus } from "@prisma/client";

/**
 * Phase 13 — course/lesson instructor assignments on the EXISTING
 * CourseInstructor join table (Phase 04), extended with role/permissions/
 * status. No duplicate assignment model. All permission checks server-side.
 *
 * LEAD default permission set: everything except platform configuration —
 * instructors can never touch membership pricing, payment provider settings,
 * system roles, global permissions, or other instructors' assignments.
 */

const log = logger.child("instructors:assignments");

export type AssignmentResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT"; message: string };

export const ASSIGNMENT_PERMISSIONS = [
  "VIEW_COURSE", "EDIT_COURSE", "MANAGE_CURRICULUM", "MANAGE_LESSONS", "PUBLISH_CONTENT",
  "VIEW_ENROLLED_STUDENTS", "REVIEW_ASSESSMENTS", "ANSWER_COURSE_QUESTIONS",
  "MODERATE_COURSE_DISCUSSIONS", "MANAGE_COURSE_LIVE_SESSIONS",
] as const;
export type AssignmentPermission = (typeof ASSIGNMENT_PERMISSIONS)[number];

export const LEAD_DEFAULT_PERMISSIONS: AssignmentPermission[] = [...ASSIGNMENT_PERMISSIONS];
export const SUPPORTING_DEFAULT_PERMISSIONS: AssignmentPermission[] = [
  "VIEW_COURSE", "VIEW_ENROLLED_STUDENTS", "REVIEW_ASSESSMENTS", "ANSWER_COURSE_QUESTIONS",
];

export function normalizePermissions(role: CourseInstructorRole, permissions: AssignmentPermission[] | null | undefined): AssignmentPermission[] | null {
  if (!permissions) return null; // null = role default
  const valid = permissions.filter((permission) => (ASSIGNMENT_PERMISSIONS as readonly string[]).includes(permission));
  return [...new Set(valid)];
}

/** Permission check: explicit assignment permissions or role defaults. */
export async function hasAssignmentPermission(actor: SessionUser, courseId: string, permission: AssignmentPermission): Promise<boolean> {
  const assignment = await db.courseInstructor.findUnique({
    where: { courseId_userId: { courseId, userId: actor.id } },
    select: { status: true, role: true, permissions: true, startsAt: true, endsAt: true },
  });
  if (!assignment || assignment.status !== "ACTIVE") return false;
  const now = new Date();
  if (assignment.startsAt && assignment.startsAt > now) return false;
  if (assignment.endsAt && assignment.endsAt < now) return false;
  const granted = (assignment.permissions as AssignmentPermission[] | null)
    ?? (assignment.role === "LEAD" ? LEAD_DEFAULT_PERMISSIONS : SUPPORTING_DEFAULT_PERMISSIONS);
  return granted.includes(permission);
}

/** Courses the instructor is actively assigned to. */
export async function listAssignedCourses(userId: string): Promise<{
  id: string; slug: string; title: string; role: CourseInstructorRole; status: CourseInstructorStatus; permissions: AssignmentPermission[] | null;
  enrolledCount: number; completedCount: number; assignmentId: string;
}[]> {
  const assignments = await db.courseInstructor.findMany({
    where: { userId, status: { in: ["ACTIVE", "SUSPENDED"] } },
    include: { course: { include: { enrollments: { select: { status: true } } } } },
    orderBy: { assignedAt: "desc" },
    take: 50,
  });
  return assignments.map((assignment) => ({
    id: assignment.course.id,
    slug: assignment.course.slug,
    title: assignment.course.title,
    role: assignment.role,
    status: assignment.status,
    permissions: (assignment.permissions as AssignmentPermission[] | null),
    enrolledCount: assignment.course.enrollments.length,
    completedCount: assignment.course.enrollments.filter((row) => row.status === "COMPLETED").length,
    assignmentId: assignment.id,
  }));
}

/** Admin assigns an instructor to a course. */
export async function assignInstructorToCourse(
  actor: SessionUser,
  input: {
    courseId: string;
    instructorId: string;
    role: CourseInstructorRole;
    permissions?: AssignmentPermission[] | null;
    responsibilities?: string | null;
    startsAt?: Date | null;
    endsAt?: Date | null;
  },
): Promise<AssignmentResult<{ id: string }>> {
  if (!hasPermission(actor, "instructors:manage")) return { ok: false, code: "FORBIDDEN", message: "Instructor management required." };
  if (input.instructorId === actor.id) {
    await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "instructors.assignment.selfAssignDenied", targetType: "courseInstructor", targetId: input.courseId });
    return { ok: false, code: "FORBIDDEN", message: "You cannot assign yourself to a course." };
  }
  const course = await db.course.findUnique({ where: { id: input.courseId }, select: { id: true, title: true } });
  if (!course) return { ok: false, code: "NOT_FOUND", message: "Course not found." };
  const instructor = await db.user.findUnique({ where: { id: input.instructorId }, select: { id: true, role: true, email: true } });
  if (!instructor || !["INSTRUCTOR", "MENTOR", "MODERATOR", "ADMIN", "SUPER_ADMIN"].includes(instructor.role)) {
    return { ok: false, code: "VALIDATION", message: "Select an instructor (or admin) account." };
  }
  if (input.startsAt && input.endsAt && input.startsAt > input.endsAt) return { ok: false, code: "VALIDATION", message: "Assignment start must precede its end." };
  const normalized = normalizePermissions(input.role, input.permissions);
  if (normalized && normalized.length === 0) return { ok: false, code: "VALIDATION", message: "An assignment needs at least one permission (or the role default)." };
  const existing = await db.courseInstructor.findUnique({ where: { courseId_userId: { courseId: input.courseId, userId: input.instructorId } }, select: { id: true, status: true } });
  const base = {
    role: input.role,
    permissions: normalized ? (normalized as unknown as Prisma.InputJsonValue) : Prisma.JsonNull,
    responsibilities: input.responsibilities?.trim() || null,
    startsAt: input.startsAt ?? null,
    endsAt: input.endsAt ?? null,
    assignedById: actor.id,
  };
  const assignment = existing
    ? await db.courseInstructor.update({
        where: { id: existing.id },
        data: { ...base, ...(existing.status === "ENDED" ? { status: "ACTIVE" as const } : {}) },
        select: { id: true },
      })
    : await db.courseInstructor.create({
        data: { courseId: input.courseId, userId: input.instructorId, ...base },
        select: { id: true },
      });
  await writeAudit({
    actorId: actor.id, actorEmail: actor.email,
    action: existing ? "instructors.assignment.update" : "instructors.assignment.create",
    targetType: "courseInstructor", targetId: assignment.id,
    metadata: { courseId: input.courseId, instructorId: input.instructorId, role: input.role, permissions: normalized },
  });
  const message = existing
    ? `Your assignment on “${course.title}” was updated.`
    : `You were assigned as ${input.role.toLowerCase()} instructor on “${course.title}”.`;
  await createNotification({
    userId: input.instructorId,
    type: "ANNOUNCEMENT",
    title: existing ? "Course assignment updated" : "You were assigned to a course",
    message,
    actionUrl: "/instructor/courses",
  }).catch((notifyError) => log.warn("assignment notification failed", { error: String(notifyError) }));
  return { ok: true, data: { id: assignment.id } };
}

export async function setAssignmentStatus(
  actor: SessionUser,
  assignmentId: string,
  status: CourseInstructorStatus,
): Promise<AssignmentResult<{ id: string }>> {
  if (!hasPermission(actor, "instructors:manage")) return { ok: false, code: "FORBIDDEN", message: "Instructor management required." };
  const assignment = await db.courseInstructor.findUnique({ where: { id: assignmentId }, select: { id: true, userId: true, courseId: true } });
  if (!assignment) return { ok: false, code: "NOT_FOUND", message: "Assignment not found." };
  await db.courseInstructor.update({ where: { id: assignment.id }, data: { status }, select: { id: true } });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: `instructors.assignment.${status.toLowerCase()}`, targetType: "courseInstructor", targetId: assignment.id, metadata: { courseId: assignment.courseId, instructorId: assignment.userId } });
  return { ok: true, data: { id: assignment.id } };
}

export async function removeAssignment(actor: SessionUser, assignmentId: string): Promise<AssignmentResult<{ id: string }>> {
  if (!hasPermission(actor, "instructors:manage")) return { ok: false, code: "FORBIDDEN", message: "Instructor management required." };
  const assignment = await db.courseInstructor.findUnique({ where: { id: assignmentId }, select: { id: true, userId: true, courseId: true } });
  if (!assignment) return { ok: false, code: "NOT_FOUND", message: "Assignment not found." };
  await db.courseInstructor.delete({ where: { id: assignment.id } });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "instructors.assignment.remove", targetType: "courseInstructor", targetId: assignment.id, metadata: { courseId: assignment.courseId, instructorId: assignment.userId } });
  return { ok: true, data: { id: assignment.id } };
}

/** Lesson-level scoping for an assignment. */
export async function assignLessons(
  actor: SessionUser,
  input: { assignmentId: string; lessonIds: string[] },
): Promise<AssignmentResult<{ count: number }>> {
  if (!hasPermission(actor, "instructors:manage")) return { ok: false, code: "FORBIDDEN", message: "Instructor management required." };
  const assignment = await db.courseInstructor.findUnique({ where: { id: input.assignmentId }, select: { id: true, courseId: true } });
  if (!assignment) return { ok: false, code: "NOT_FOUND", message: "Assignment not found." };
  const lessons = await db.lesson.findMany({ where: { id: { in: input.lessonIds }, courseId: assignment.courseId }, select: { id: true } });
  if (lessons.length !== input.lessonIds.length) return { ok: false, code: "VALIDATION", message: "Some lessons do not belong to this course." };
  await db.$transaction(async (tx) => {
    await tx.instructorLessonAssignment.deleteMany({ where: { courseInstructorId: assignment.id } });
    await tx.instructorLessonAssignment.createMany({ data: input.lessonIds.map((lessonId) => ({ courseInstructorId: assignment.id, lessonId })) });
  });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "instructors.assignment.lessons", targetType: "courseInstructor", targetId: assignment.id, metadata: { lessonCount: input.lessonIds.length } });
  return { ok: true, data: { count: input.lessonIds.length } };
}

/** Full assignment history (admin) — real rows only. */
export async function assignmentHistory(actor: SessionUser, courseId?: string): Promise<AssignmentResult<{
  id: string; courseTitle: string; courseSlug: string; instructorName: string; instructorEmail: string; role: string; status: string;
  permissions: AssignmentPermission[] | null; assignedAt: Date; startsAt: Date | null; endsAt: Date | null; assignedByName: string | null; responsibilities: string | null;
}[]>> {
  if (!hasPermission(actor, "instructors:manage")) return { ok: false, code: "FORBIDDEN", message: "Instructor management required." };
  const assignments = await db.courseInstructor.findMany({
    where: courseId ? { courseId } : {},
    include: {
      course: { select: { title: true, slug: true } },
      user: { select: { name: true, email: true, profile: { select: { displayName: true } } } },
      assignedBy: { select: { name: true, email: true } },
    },
    orderBy: { assignedAt: "desc" },
    take: 150,
  });
  return {
    ok: true,
    data: assignments.map((assignment) => ({
      id: assignment.id,
      courseTitle: assignment.course.title,
      courseSlug: assignment.course.slug,
      instructorName: assignment.user.profile?.displayName ?? assignment.user.name ?? assignment.user.email,
      instructorEmail: assignment.user.email,
      role: assignment.role,
      status: assignment.status,
      permissions: (assignment.permissions as AssignmentPermission[] | null),
      assignedAt: assignment.assignedAt,
      startsAt: assignment.startsAt,
      endsAt: assignment.endsAt,
      assignedByName: assignment.assignedBy ? (assignment.assignedBy.name ?? assignment.assignedBy.email) : null,
      responsibilities: assignment.responsibilities,
    })),
  };
}
