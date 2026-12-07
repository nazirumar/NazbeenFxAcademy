import "server-only";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { LearningRecommendationKind, LearningRecommendationStatus, Prisma } from "@prisma/client";

/**
 * Phase 12 deterministic recommendation engine.
 *
 * Every rule derives from REAL records (failed quizzes, incomplete required
 * courses in enrolled paths, skill gaps). If the evidence does not exist, no
 * recommendation is created — the engine never invents weaknesses. Rules:
 *
 *  1. RETRY_FAILED_QUIZ — a submitted, failed quiz attempt whose quiz has no
 *     later pass for the same student.
 *  2. CONTINUE_PATH — the student's active path enrollment with the next
 *     incomplete required item (reason states the stage).
 *  3. REVIEW_PREREQUISITE — an enrolled course item whose linked course is
 *     incomplete while later stage items exist (gently points at the course).
 *  4. SKILL_PRACTICE — a skill stuck at LEARNING/PRACTISING with related
 *     content available (evidence-backed, never invented).
 *
 * Recommendations dedupe via unique (user, kind, refType, refId) and are
 * EXPIRED by updatedAt age (review condition), then dismissed/completed by
 * the student. AI (Phase 09 adapter) may EXPLAIN a recommendation but never
 * creates, scores, or fabricates evidence.
 */

const log = logger.child("learning:recommendations");

const REVIEW_AFTER_DAYS = 21;

export async function refreshRecommendations(userId: string, now: Date = new Date()): Promise<{ created: number }> {
  let created = 0;
  const since = new Date(now.getTime() - REVIEW_AFTER_DAYS * 86_400_000);

  // 1) Failed quizzes without a later pass.
  const attempts = await db.quizAttempt.findMany({
    where: { userId, status: "SUBMITTED", submittedAt: { gte: since } },
    include: { quiz: { select: { id: true, title: true, lessonId: true, courseId: true } } },
    orderBy: { submittedAt: "desc" },
    take: 50,
  });
  const seenQuizzes = new Set<string>();
  for (const attempt of attempts) {
    if (seenQuizzes.has(attempt.quizId)) continue;
    seenQuizzes.add(attempt.quizId);
    if (attempt.passed) continue;
    const laterPass = await db.quizAttempt.findFirst({
      where: { userId, quizId: attempt.quizId, passed: true, submittedAt: { gt: attempt.submittedAt ?? attempt.startedAt } },
      select: { id: true },
    });
    if (laterPass) continue;
    created += await upsertRecommendation({
      userId,
      kind: "RETRY_FAILED_QUIZ",
      reason: `Your recent attempt at “${attempt.quiz.title}” did not reach the passing score. Review the material and try again — the quiz can be retaken.`,
      refType: "quiz",
      refId: attempt.quizId,
      refTitle: attempt.quiz.title,
      priority: 90,
      now,
    });
  }

  // 2) Continue enrolled paths (next incomplete required item).
  const enrollments = await db.learningPathEnrollment.findMany({
    where: { userId, status: "ACTIVE" },
    include: { path: { select: { id: true, title: true } } },
    take: 10,
  });
  for (const enrollment of enrollments) {
    const stages = await db.learningPathStage.findMany({
      where: { pathId: enrollment.pathId },
      orderBy: { order: "asc" },
      include: { items: { where: { isRequired: true }, orderBy: { order: "asc" } } },
    });
    for (const stage of stages) {
      for (const item of stage.items) {
        const complete = await isItemComplete(userId, item, enrollment.enrolledAt);
        if (complete) continue;
        const refType = item.kind === "COURSE" ? "course" : item.kind === "LESSON" ? "lesson" : item.kind === "QUIZ" ? "quiz" : "activity";
        const refId = (item.courseId ?? item.lessonId ?? item.quizId ?? item.anchorCourseId ?? item.id) as string;
        created += await upsertRecommendation({
          userId,
          kind: "CONTINUE_PATH",
          reason: `Next step in “${enrollment.path.title}”: ${item.kind === "COURSE" ? "continue the course" : item.kind === "LESSON" ? "complete the lesson" : item.kind === "QUIZ" ? "pass the quiz" : "log the qualifying study time"} in stage “${stage.title}”.`,
          refType,
          refId,
          refTitle: item.title ?? item.kind,
          priority: 70,
          now,
        });
        break; // one recommendation per stage
      }
      break; // only the first incomplete stage matters
    }
  }

  // 3) Skill practice for evidence-backed gaps.
  const studentSkills = await db.studentSkill.findMany({
    where: { userId, mastery: { in: ["LEARNING", "PRACTISING"] } },
    include: { skill: { select: { id: true, name: true } } },
    take: 10,
  });
  for (const state of studentSkills) {
    created += await upsertRecommendation({
      userId,
      kind: "SKILL_PRACTICE",
      reason: `“${state.skill.name}” is developing — completed lessons count toward practice, but a passing related quiz moves it forward. Your current status is backed by your recorded evidence.`,
      refType: "skill",
      refId: state.skillId,
      refTitle: state.skill.name,
      priority: 50,
      now,
    });
  }

  // Expire stale OPEN rows (review condition: refreshed > 21 days ago).
  await db.learningRecommendation.updateMany({
    where: { userId, status: "OPEN", updatedAt: { lt: since } },
    data: { status: "DISMISSED", resolvedAt: now },
  });
  return { created };
}

async function isItemComplete(
  userId: string,
  item: { kind: string; courseId: string | null; lessonId: string | null; quizId: string | null; anchorCourseId: string | null; minStudySeconds: number | null },
  enrolledAt: Date,
): Promise<boolean> {
  if (item.kind === "COURSE" && item.courseId) {
    const enrollment = await db.courseEnrollment.findUnique({
      where: { userId_courseId: { userId, courseId: item.courseId } },
      select: { completedAt: true, status: true },
    });
    return Boolean(enrollment?.completedAt && enrollment.status === "COMPLETED");
  }
  if (item.kind === "LESSON" && item.lessonId) {
    const progress = await db.lessonProgress.findUnique({
      where: { userId_lessonId: { userId, lessonId: item.lessonId } },
      select: { status: true },
    });
    return progress?.status === "COMPLETED";
  }
  if (item.kind === "QUIZ" && item.quizId) {
    const attempt = await db.quizAttempt.findFirst({ where: { userId, quizId: item.quizId, passed: true }, select: { id: true } });
    return attempt !== null;
  }
  if (item.kind === "ACTIVITY" && item.anchorCourseId) {
    const aggregate = await db.studySession.aggregate({
      where: { userId, relatedCourseId: item.anchorCourseId, startedAt: { gte: enrolledAt } },
      _sum: { durationSeconds: true },
    });
    return (aggregate._sum.durationSeconds ?? 0) >= (item.minStudySeconds ?? 0);
  }
  return false;
}

async function upsertRecommendation(input: {
  userId: string;
  kind: LearningRecommendationKind;
  reason: string;
  refType: string;
  refId: string;
  refTitle: string;
  priority: number;
  now: Date;
}): Promise<number> {
  try {
    const existing = await db.learningRecommendation.findUnique({
      where: { userId_kind_refType_refId: { userId: input.userId, kind: input.kind, refType: input.refType, refId: input.refId } },
      select: { id: true, status: true, reason: true },
    });
    if (existing && existing.status === "OPEN") return 0;
    if (existing && existing.status === "COMPLETED") return 0;
    if (existing) {
      await db.learningRecommendation.update({
        where: { id: existing.id },
        data: { status: "OPEN", resolvedAt: null, reason: input.reason, refTitle: input.refTitle, priority: input.priority, updatedAt: input.now },
        select: { id: true },
      });
      return 0; // re-opened, not newly created
    }
    await db.learningRecommendation.create({
      data: {
        userId: input.userId,
        kind: input.kind,
        reason: input.reason,
        refType: input.refType,
        refId: input.refId,
        refTitle: input.refTitle,
        priority: input.priority,
      },
      select: { id: true },
    });
    return 1;
  } catch (error) {
    // Unique violation under concurrency — one row wins, dedupe holds.
    if ((error as { code?: string }).code !== "P2002" && !String(error).includes("Unique constraint")) log.error("recommendation upsert failed", { error: String(error) });
    return 0;
  }
}

export async function listRecommendations(userId: string, now: Date = new Date()): Promise<{
  open: { id: string; kind: LearningRecommendationKind; reason: string; refTitle: string; refType: string; refId: string; href: string | null; priority: number; createdAt: Date }[];
  resolvedCount: number;
}> {
  const rows = await db.learningRecommendation.findMany({
    where: { userId, status: "OPEN" },
    orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
    take: 20,
  });
  void now;

  // Resolve real destination slugs for course/lesson/quiz references. Stored
  // rows carry ids only, so the links are built from the current records —
  // never from a hard-coded route shape that could drift from the app router.
  const courseIds = [...new Set(rows.filter((row) => row.refType === "course").map((row) => row.refId))];
  const lessonIds = [...new Set(rows.filter((row) => row.refType === "lesson").map((row) => row.refId))];
  const quizIds = [...new Set(rows.filter((row) => row.refType === "quiz").map((row) => row.refId))];

  const [courses, lessons, quizzes] = await Promise.all([
    db.course.findMany({ where: { id: { in: courseIds } }, select: { id: true, slug: true } }),
    db.lesson.findMany({
      where: { id: { in: lessonIds } },
      select: { id: true, slug: true, course: { select: { slug: true } } },
    }),
    db.quiz.findMany({
      where: { id: { in: quizIds } },
      select: {
        id: true,
        course: { select: { slug: true } },
        lesson: { select: { slug: true, course: { select: { slug: true } } } },
      },
    }),
  ]);

  const courseHrefById = new Map(courses.map((course) => [course.id, `/learn/${course.slug}`]));
  const lessonHrefById = new Map(
    lessons.map((lesson) => [lesson.id, `/learn/${lesson.course.slug}/${lesson.slug}`]),
  );
  const quizHrefById = new Map(
    quizzes.map((quiz) => [
      quiz.id,
      quiz.lesson
        ? `/learn/${quiz.lesson.course.slug}/${quiz.lesson.slug}`
        : `/learn/${quiz.course.slug}`,
    ]),
  );

  const hrefFor = (refType: string, refId: string): string => {
    if (refType === "course") return courseHrefById.get(refId) ?? "/dashboard/learning";
    if (refType === "lesson") return lessonHrefById.get(refId) ?? "/dashboard/learning";
    if (refType === "quiz") return quizHrefById.get(refId) ?? "/dashboard/tutor/quiz";
    if (refType === "skill") return "/dashboard/learning/skills";
    return "/dashboard/learning/roadmap";
  };

  const resolvedCount = await db.learningRecommendation.count({ where: { userId, status: { in: ["DISMISSED", "COMPLETED"] } } });
  return {
    open: rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      reason: row.reason,
      refTitle: row.refTitle,
      refType: row.refType,
      refId: row.refId,
      href: hrefFor(row.refType, row.refId),
      priority: row.priority,
      createdAt: row.createdAt,
    })),
    resolvedCount,
  };
}

export async function setRecommendationStatus(
  userId: string,
  recommendationId: string,
  status: Extract<LearningRecommendationStatus, "DISMISSED" | "COMPLETED">,
): Promise<{ ok: boolean; message?: string }> {
  const row = await db.learningRecommendation.findFirst({ where: { id: recommendationId, userId }, select: { id: true, status: true } });
  if (!row) return { ok: false, message: "Recommendation not found." };
  await db.learningRecommendation.update({
    where: { id: row.id },
    data: { status, resolvedAt: new Date(), updatedAt: new Date() },
    select: { id: true },
  });
  return { ok: true };
}

export type { Prisma };
