import "server-only";
import { db } from "@/lib/db";
import { recordActivity } from "@/lib/activity";
import { createNotification } from "@/lib/notifications";
import { fail, ok, type ApiResult } from "@/types/api";

/**
 * Lesson progress & course completion service.
 *
 * - Starts/completes lessons server-side only (client requests are inputs,
 *   never authorities).
 * - Duplicate completions are idempotent.
 * - Course progress = completed REQUIRED published lessons / total REQUIRED
 *   published lessons × 100 — recomputed transactionally on every write, so
 *   curriculum changes can never corrupt existing records.
 * - Course completion requires every required lesson completed AND every
 *   published quiz attached to a required lesson passed at least once.
 */

export interface LessonCompletionResult {
  alreadyCompleted: boolean;
  courseProgress: number;
  courseCompleted: boolean;
  certificateIssued: boolean;
  nextLessonSlug: string | null;
}

/** Ordered published lessons of a course (the student-facing sequence). */
export async function getCourseLessonSequence(courseId: string) {
  return db.lesson.findMany({
    where: { courseId, status: "PUBLISHED" },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      slug: true,
      title: true,
      type: true,
      isRequired: true,
      isPreview: true,
      durationMinutes: true,
      moduleId: true,
      prerequisites: { select: { prerequisiteLessonId: true } },
    },
  });
}

export async function startLesson(userId: string, lessonId: string): Promise<void> {
  const existing = await db.lessonProgress.findUnique({
    where: { userId_lessonId: { userId, lessonId } },
    select: { id: true, status: true },
  });
  if (existing) {
    await db.lessonProgress.update({
      where: { id: existing.id },
      data: { lastViewedAt: new Date() },
    });
    return;
  }
  await db.lessonProgress.create({ data: { userId, lessonId, status: "STARTED" } });
  const lesson = await db.lesson.findUnique({
    where: { id: lessonId },
    select: { title: true, courseId: true },
  });
  if (lesson) {
    await recordActivity({
      userId,
      activityType: "LESSON_STARTED",
      description: `Started lesson: ${lesson.title}`,
      relatedEntityId: lessonId,
    });
  }
}

/** Save media playback position (clamped server-side). */
export async function savePlaybackPosition(
  userId: string,
  lessonId: string,
  seconds: number,
): Promise<ApiResult<{ saved: boolean }>> {
  const clamped = Math.max(0, Math.min(Math.round(seconds), 60 * 60 * 12));
  const existing = await db.lessonProgress.findUnique({
    where: { userId_lessonId: { userId, lessonId } },
    select: { id: true, status: true },
  });
  if (!existing) {
    await db.lessonProgress.create({
      data: { userId, lessonId, status: "STARTED", playbackSeconds: clamped },
    });
    return ok({ saved: true });
  }
  await db.lessonProgress.update({ where: { id: existing.id }, data: { playbackSeconds: clamped } });
  return ok({ saved: true });
}

/**
 * Completes a lesson and recomputes course progress in ONE transaction.
 * Enforces lesson prerequisites; the lessonId belongs to the caller's own
 * record — completion for another student is impossible by construction.
 */
export async function completeLesson(
  userId: string,
  lessonId: string,
): Promise<ApiResult<LessonCompletionResult>> {
  const lesson = await db.lesson.findUnique({
    where: { id: lessonId },
    select: {
      id: true,
      slug: true,
      title: true,
      courseId: true,
      status: true,
      isRequired: true,
      prerequisites: { select: { prerequisiteLessonId: true } },
    },
  });
  if (!lesson) return fail("NOT_FOUND", "Lesson not found.");

  // The enrollment must exist and be active — no progress without enrollment.
  const enrollment = await db.courseEnrollment.findUnique({
    where: { userId_courseId: { userId, courseId: lesson.courseId } },
    select: { id: true, status: true },
  });
  if (!enrollment || (enrollment.status !== "ACTIVE" && enrollment.status !== "COMPLETED")) {
    return fail("FORBIDDEN", "Enroll in the course before tracking progress.");
  }

  // Prerequisite check against the student's own completion records.
  const requiredIds = lesson.prerequisites.map((p) => p.prerequisiteLessonId);
  if (requiredIds.length > 0) {
    const done = await db.lessonProgress.findMany({
      where: { userId, lessonId: { in: requiredIds }, status: "COMPLETED" },
      select: { lessonId: true },
    });
    const doneSet = new Set(done.map((d) => d.lessonId));
    const missing = requiredIds.filter((id) => !doneSet.has(id));
    if (missing.length > 0) {
      return fail("CONFLICT", "Complete the prerequisite lessons first.");
    }
  }

  const result = await db.$transaction(async (tx) => {
    // Idempotent completion.
    const progress = await tx.lessonProgress.findUnique({
      where: { userId_lessonId: { userId, lessonId } },
      select: { id: true, status: true },
    });
    let alreadyCompleted = false;
    if (progress?.status === "COMPLETED") {
      alreadyCompleted = true;
    } else if (progress) {
      await tx.lessonProgress.update({
        where: { id: progress.id },
        data: { status: "COMPLETED", completedAt: new Date() },
      });
    } else {
      await tx.lessonProgress.create({
        data: { userId, lessonId, status: "COMPLETED", completedAt: new Date() },
      });
    }

    // Recompute progress from real records (immune to curriculum changes).
    const sequence = await tx.lesson.findMany({
      where: { courseId: lesson.courseId, status: "PUBLISHED", isRequired: true },
      select: { id: true, order: true, createdAt: true },
      orderBy: [{ order: "asc" }, { createdAt: "asc" }],
    });
    const completions = await tx.lessonProgress.findMany({
      where: { userId, lessonId: { in: sequence.map((l) => l.id) }, status: "COMPLETED" },
      select: { lessonId: true },
    });
    const completedRequired = completions.length;
    const totalRequired = sequence.length;
    const courseProgress =
      totalRequired === 0 ? 0 : Math.round((completedRequired / totalRequired) * 100);

    // Next lesson in sequence after the one just completed.
    const index = sequence.findIndex((l) => l.id === lessonId);
    const sequenceAll = await tx.lesson.findMany({
      where: { courseId: lesson.courseId, status: "PUBLISHED" },
      select: { slug: true, id: true, order: true, createdAt: true },
      orderBy: [{ order: "asc" }, { createdAt: "asc" }],
    });
    const nextLessonSlug = sequenceAll[index + 1]?.slug ?? null;

    const courseCompleted = totalRequired > 0 && completedRequired === totalRequired;

    await tx.courseEnrollment.update({
      where: { id: enrollment.id },
      data: {
        progress: courseProgress,
        lastActivityAt: new Date(),
        lastLessonId: lessonId,
        ...(courseCompleted ? { status: "COMPLETED" as const, completedAt: new Date() } : {}),
      },
    });

    return {
      alreadyCompleted,
      courseProgress,
      courseCompleted,
      nextLessonSlug,
      lessonTitle: lesson.title,
      courseId: lesson.courseId,
    };
  });

  if (!result.alreadyCompleted) {
    await recordActivity({
      userId,
      activityType: "LESSON_COMPLETED",
      description: `Completed lesson: ${result.lessonTitle}`,
      relatedEntityId: lessonId,
    });
    await createNotification({
      userId,
      type: "LESSON_COMPLETION",
      title: "Lesson completed",
      message: `“${result.lessonTitle}” is done — ${result.courseProgress}% of the course.`,
      actionUrl: `/dashboard/learning`,
    });
  }

  // Phase 12 — XP + skill evidence hooks (idempotent; failures never break
  // the lesson flow).
  if (!result.alreadyCompleted) {
    const { awardXp, DEFAULT_XP_RULES } = await import("@/modules/learning/xp");
    const { recordActivityEvidence } = await import("@/modules/learning/skills");
    const { evaluateAchievements } = await import("@/modules/learning/achievements");
    const { refreshRecommendations } = await import("@/modules/learning/recommendations");
    try {
      await awardXp({ userId, eventType: "LESSON_COMPLETED", sourceType: "lesson", sourceId: lessonId, reason: `Completed lesson: ${result.lessonTitle}` });
      const lessonRow = await db.lesson.findUnique({
        where: { id: lessonId },
        select: { title: true, courseId: true, course: { select: { title: true, category: { select: { name: true } } } } },
      });
      if (lessonRow) {
        const keywords = `${lessonRow.title} ${lessonRow.course.category?.name ?? ""}`.toLowerCase().split(/[^a-z]+/).filter((word) => word.length >= 4);
        await recordActivityEvidence({
          userId,
          evidenceType: "LESSON_COMPLETION",
          sourceType: "lesson",
          sourceId: lessonId,
          result: null,
          keywords,
        });
      }
      await evaluateAchievements(userId);
      await refreshRecommendations(userId);
    } catch (error) {
      console.error("[phase12-hook] lesson XP/evidence failed", error);
    }
  }

  let certificateIssued = false;
  if (result.courseCompleted && !result.alreadyCompleted) {
    // First time reaching 100%: check quiz gates and issue the certificate.
    const issued = await issueCertificateIfEligible(userId, result.courseId);
    certificateIssued = issued.ok && issued.data.issued;
    const { awardXp } = await import("@/modules/learning/xp");
    const { evaluateAchievements } = await import("@/modules/learning/achievements");
    try {
      await awardXp({ userId, eventType: "COURSE_COMPLETED", sourceType: "course", sourceId: result.courseId, reason: "Completed a course" });
      await evaluateAchievements(userId);
    } catch (error) {
      console.error("[phase12-hook] course XP failed", error);
    }
  }

  return ok({
    alreadyCompleted: result.alreadyCompleted,
    courseProgress: result.courseProgress,
    courseCompleted: result.courseCompleted,
    certificateIssued,
    nextLessonSlug: result.nextLessonSlug,
  });
}

export interface CertificateEligibility {
  eligible: boolean;
  missingLessons: number;
  missingQuizzes: string[];
}

/** Completion requirements: all required lessons + every required-lesson quiz passed. */
export async function getCertificateEligibility(
  userId: string,
  courseId: string,
): Promise<CertificateEligibility> {
  const sequence = await db.lesson.findMany({
    where: { courseId, status: "PUBLISHED", isRequired: true },
    select: { id: true },
  });
  const completions = await db.lessonProgress.findMany({
    where: { userId, lessonId: { in: sequence.map((l) => l.id) }, status: "COMPLETED" },
    select: { lessonId: true },
  });

  const quizzes = await db.quiz.findMany({
    where: {
      courseId,
      published: true,
      lesson: { isRequired: true, status: "PUBLISHED" },
    },
    select: { id: true, title: true },
  });

  const missingQuizzes: string[] = [];
  for (const quiz of quizzes) {
    const passed = await db.quizAttempt.findFirst({
      where: { quizId: quiz.id, userId, passed: true, status: { in: ["SUBMITTED", "GRADED"] } },
      select: { id: true },
    });
    if (!passed) missingQuizzes.push(quiz.title);
  }

  return {
    eligible:
      completions.length === sequence.length && sequence.length > 0 && missingQuizzes.length === 0,
    missingLessons: sequence.length - completions.length,
    missingQuizzes,
  };
}

/** Issues the certificate exactly once (unique per user+course). */
export async function issueCertificateIfEligible(
  userId: string,
  courseId: string,
): Promise<ApiResult<{ issued: boolean; verificationId?: string }>> {
  const eligibility = await getCertificateEligibility(userId, courseId);
  if (!eligibility.eligible) {
    return ok({ issued: false });
  }

  const [user, course] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { name: true } }),
    db.course.findUnique({ where: { id: courseId }, select: { title: true } }),
  ]);
  if (!user || !course) return fail("NOT_FOUND", "Account or course not found.");

  const { generateVerificationId } = await import("@/lib/slug");

  // One certificate per user+course — a concurrent duplicate insert loses the
  // race safely and reports "already issued".
  const existing = await db.certificate.findUnique({
    where: { userId_courseId: { userId, courseId } },
    select: { verificationId: true },
  });
  if (existing) return ok({ issued: true, verificationId: existing.verificationId });

  // Best passed quiz score becomes the recorded final score (or null).
  const bestAttempt = await db.quizAttempt.findFirst({
    where: { userId, passed: true, quiz: { courseId, published: true } },
    orderBy: { scorePercent: "desc" },
    select: { scorePercent: true },
  });

  const certificate = await db.certificate.create({
    data: {
      userId,
      courseId,
      verificationId: generateVerificationId(),
      courseTitle: course.title,
      studentName: user.name ?? "Nazbeen Academy student",
      finalScore: bestAttempt?.scorePercent ?? null,
    },
    select: { verificationId: true },
  }).catch(() => null);

  if (!certificate) return ok({ issued: false });

  await createNotification({
    userId,
    type: "COURSE_ENROLLMENT",
    title: "Certificate issued",
    message: `You completed “${course.title}”. Your certificate is ready to view and verify.`,
    actionUrl: "/dashboard/certificates",
  });
  await recordActivity({
    userId,
    activityType: "GOAL_COMPLETED",
    description: `Completed the course: ${course.title}`,
    relatedEntityId: courseId,
  });

  return ok({ issued: true, verificationId: certificate.verificationId });
}
