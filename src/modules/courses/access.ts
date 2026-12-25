import "server-only";
import { db } from "@/lib/db";
import { hasMinimumRole, type Role } from "@/modules/auth/roles";
import type { SessionUser } from "@/types/auth";

/**
 * Centralized course-access service. Every course page, lesson retrieval,
 * attachment download and API route resolves access HERE — never from
 * browser parameters. Premium access is resolved by the entitlement engine:
 * unentitled viewers get PAYMENT_REQUIRED (no fake entitlements), Pro members
 * and enrolled students proceed.
 */

export type CourseAccessReason =
  | "FREE"
  | "ENROLLED"
  | "PREVIEW"
  | "ADMIN"
  | "INSTRUCTOR"
  | "PAYMENT_REQUIRED"
  | "NOT_PUBLISHED"
  | "NOT_AUTHORIZED"
  | "NOT_ENROLLED";

export interface CourseAccessResult {
  allowed: boolean;
  reason: CourseAccessReason;
}

export interface CourseAccessShape {
  status: string;
  access: string;
}

/** Pure decision core — unit-tested. `hasPremium` is resolved server-side by
 * the entitlement engine (never from browser parameters). */
export function decideCourseAccess(
  viewer: { role: Role; enrolled: boolean; hasPremium?: boolean } | null,
  course: CourseAccessShape,
  options: { requireEnrollment?: boolean } = {},
): CourseAccessResult {
  const isManager =
    viewer !== null &&
    (hasMinimumRole({ role: viewer.role }, "ADMIN") || viewer.role === "INSTRUCTOR" || viewer.role === "MODERATOR");

  // Verified membership unlocks premium courses for any signed-in viewer.
  if (viewer && viewer.hasPremium && course.access === "PREMIUM") {
    return { allowed: true, reason: "ENROLLED" };
  }

  if (viewer && isManager) {
    // Admins/instructors/moderators may open any course, but drafts only for
    // ADMIN+ or assigned instructors (assignment checked by callers that
    // load instructor bindings; the moderator/admin path stays role-based).
    if (course.status === "PUBLISHED" || course.status === "ARCHIVED") {
      return { allowed: true, reason: viewer.role === "INSTRUCTOR" ? "INSTRUCTOR" : "ADMIN" };
    }
    if (hasMinimumRole({ role: viewer.role }, "ADMIN")) return { allowed: true, reason: "ADMIN" };
    if (viewer.role === "INSTRUCTOR") return { allowed: true, reason: "INSTRUCTOR" };
  }

  if (course.status !== "PUBLISHED") {
    return { allowed: false, reason: "NOT_PUBLISHED" };
  }

  if (viewer && viewer.enrolled) {
    return { allowed: true, reason: "ENROLLED" };
  }

  if (course.access === "PREMIUM") {
    // Preview lessons are the only premium surface non-enrolled students may
    // open (lesson-level decision handled by callers with requireEnrollment).
    if (options.requireEnrollment) {
      return { allowed: false, reason: "PAYMENT_REQUIRED" };
    }
    return { allowed: false, reason: "PREVIEW" };
  }

  // Free published course: any signed-in student may enroll; anonymous
  // visitors can browse the marketing pages but not the player.
  if (!viewer) {
    return { allowed: false, reason: options.requireEnrollment ? "NOT_ENROLLED" : "PREVIEW" };
  }
  return options.requireEnrollment
    ? { allowed: false, reason: "NOT_ENROLLED" }
    : { allowed: true, reason: "FREE" };
}

/**
 * Whether the viewer may open the course player at all (course level).
 */
export async function resolveCourseAccess(
  viewer: SessionUser | null,
  courseId: string,
  options: { requireEnrollment?: boolean } = {},
): Promise<CourseAccessResult & { courseId: string; enrollmentId?: string }> {
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, status: true, access: true },
  });
  if (!course) return { allowed: false, reason: "NOT_AUTHORIZED", courseId };

  const enrollment = viewer
    ? await db.courseEnrollment.findUnique({
        where: { userId_courseId: { userId: viewer.id, courseId } },
        select: { id: true, status: true },
      })
    : null;
  const enrolled = enrollment?.status === "ACTIVE" || enrollment?.status === "COMPLETED";

  const { hasPremiumCourseAccess } = await import("@/modules/billing/entitlements");
  const hasPremium = viewer ? await hasPremiumCourseAccess(viewer.id) : false;
  const decision = decideCourseAccess(
    viewer ? { role: viewer.role, enrolled, hasPremium } : null,
    course,
    options,
  );
  return { ...decision, courseId, enrollmentId: enrollment?.id };
}

/**
 * Whether the viewer may open ONE lesson: course access + lesson published
 * (or manager) + premium preview rules + prerequisite completion.
 */
export async function resolveLessonAccess(
  viewer: SessionUser | null,
  lessonId: string,
): Promise<
  | {
      allowed: true;
      reason: CourseAccessReason;
      lesson: {
        id: string;
        courseId: string;
        courseSlug: string;
        courseAccess: string;
        type: string;
      };
      enrollmentId?: string;
    }
  | { allowed: false; reason: CourseAccessReason; lessonId: string }
> {
  const lesson = await db.lesson.findUnique({
    where: { id: lessonId },
    select: {
      id: true,
      courseId: true,
      status: true,
      isPreview: true,
      type: true,
      course: { select: { id: true, slug: true, status: true, access: true } },
    },
  });
  if (!lesson) return { allowed: false, reason: "NOT_AUTHORIZED", lessonId };

  const isManager =
    viewer !== null &&
    (hasMinimumRole({ role: viewer.role }, "ADMIN") || viewer.role === "INSTRUCTOR" || viewer.role === "MODERATOR");

  const enrollment = viewer
    ? await db.courseEnrollment.findUnique({
        where: { userId_courseId: { userId: viewer.id, courseId: lesson.courseId } },
        select: { id: true, status: true },
      })
    : null;
  const enrolled = enrollment?.status === "ACTIVE" || enrollment?.status === "COMPLETED";

  // Phase 05: membership entitlements gate premium lessons (server-side).
  const { hasPremiumCourseAccess } = await import("@/modules/billing/entitlements");
  const hasPremium = viewer ? await hasPremiumCourseAccess(viewer.id) : false;

  const courseDecision = decideCourseAccess(
    viewer ? { role: viewer.role, enrolled, hasPremium } : null,
    { status: lesson.course.status, access: lesson.course.access },
  );
  if (!courseDecision.allowed && !isManager) {
    return { allowed: false, reason: courseDecision.reason, lessonId };
  }

  // Published courses: lesson must be published unless the viewer manages it.
  if (lesson.status !== "PUBLISHED" && !(isManager || courseDecision.allowed && enrolled)) {
    return { allowed: false, reason: "NOT_PUBLISHED", lessonId };
  }

  // Premium: non-enrolled students without entitlement may only open
  // lessons flagged as preview.
  if (
    !isManager &&
    !hasPremium &&
    lesson.course.access === "PREMIUM" &&
    !enrolled &&
    courseDecision.reason === "PREVIEW" &&
    !lesson.isPreview
  ) {
    return { allowed: false, reason: "PAYMENT_REQUIRED", lessonId };
  }

  return {
    allowed: true,
    reason: isManager && !enrolled ? courseDecision.reason : (enrolled ? "ENROLLED" : courseDecision.reason),
    lesson: {
      id: lesson.id,
      courseId: lesson.courseId,
      courseSlug: lesson.course.slug,
      courseAccess: lesson.course.access,
      type: lesson.type,
    },
    enrollmentId: enrollment?.id,
  };
}
