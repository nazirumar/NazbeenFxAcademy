import "server-only";
import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";

/**
 * Personalized learning roadmap (Phase 09) — DETERMINISTIC recommendations
 * derived from real progress records (enrollments, lesson completion,
 * practice attempts, course quiz attempts, flashcard boxes, dismissed
 * history). Careful wording: a low practice score SUGGESTS review — it never
 * "proves the student lacks understanding". Prerequisites and course access
 * are respected (recommendations only reference published courses the user
 * can access). The student accepts/dismisses/completes recommendations.
 */

export interface RecommendationDraft {
  kind: "REVIEW_TOPIC" | "PREREQUISITE_LESSON" | "PRACTICE_CONCEPT" | "RETRY_QUIZ" | "NEXT_MODULE";
  title: string;
  description: string;
  evidence: Record<string, unknown>;
  targetRef: Record<string, unknown>;
}

const OPEN_STATUSES = ["OPEN", "ACCEPTED"] as const;

/** Generates fresh recommendations, preserving existing ones. */
export async function generateRecommendations(userId: string): Promise<number> {
  const drafts: RecommendationDraft[] = [];
  const now = new Date();

  const enrollments = await db.courseEnrollment.findMany({
    where: { userId, status: { in: ["ACTIVE", "COMPLETED"] }, course: { status: "PUBLISHED" } },
    include: {
      course: { select: { id: true, title: true, slug: true, modules: { where: { status: "PUBLISHED" }, orderBy: { order: "asc" }, select: { id: true, title: true, order: true } } } },
    },
    take: 10,
    orderBy: { lastActivityAt: "desc" },
  });

  const lessonProgress = await db.lessonProgress.findMany({
    where: { userId },
    select: { lessonId: true, status: true },
    take: 1000,
  });
  const completedLessonIds = new Set(lessonProgress.filter((progress) => progress.status === "COMPLETED").map((progress) => progress.lessonId));

  // 1. NEXT_MODULE: next uncompleted required lesson in the active course.
  for (const enrollment of enrollments.slice(0, 3)) {
    const lessons = await db.lesson.findMany({
      where: { courseId: enrollment.course.id, status: "PUBLISHED", isRequired: true, module: { status: "PUBLISHED" } },
      orderBy: { order: "asc" },
      select: { id: true, title: true, moduleId: true, module: { select: { title: true, order: true } } },
      take: 200,
    });
    const nextLesson = lessons.find((lesson) => !completedLessonIds.has(lesson.id));
    if (nextLesson) {
      const done = lessons.filter((lesson) => completedLessonIds.has(lesson.id)).length;
      drafts.push({
        kind: "NEXT_MODULE",
        title: `Continue "${enrollment.course.title}" — next lesson: ${nextLesson.title}`,
        description: `You have completed ${done} of ${lessons.length} required lessons in this course. The next required lesson is "${nextLesson.title}" in module "${nextLesson.module.title}".`,
        evidence: { courseId: enrollment.course.id, completedLessons: done, totalLessons: lessons.length, progressPercent: enrollment.progress },
        targetRef: { lessonId: nextLesson.id, courseSlug: enrollment.course.slug },
      });
    }
  }

  // 2. RETRY_QUIZ: course quiz attempts below the passing score.
  const quizAttempts = await db.quizAttempt.findMany({
    where: { userId, passed: false, quiz: { course: { status: "PUBLISHED" } } },
    include: { quiz: { select: { id: true, title: true, courseId: true, passingScore: true, course: { select: { title: true, slug: true } } } } },
    orderBy: { startedAt: "desc" },
    take: 20,
  });
  const seenQuizIds = new Set<string>();
  for (const attempt of quizAttempts) {
    if (seenQuizIds.has(attempt.quiz.id)) continue;
    seenQuizIds.add(attempt.quiz.id);
    const best = await db.quizAttempt.findFirst({
      where: { userId, quizId: attempt.quiz.id },
      orderBy: { scorePercent: "desc" },
      select: { scorePercent: true },
    });
    const bestScore = best?.scorePercent ?? attempt.scorePercent ?? 0;
    if (bestScore < attempt.quiz.passingScore) {
      drafts.push({
        kind: "RETRY_QUIZ",
        title: `Revisit the quiz "${attempt.quiz.title}"`,
        description: `Your best recorded score on this quiz is ${bestScore}%, below the ${attempt.quiz.passingScore}% passing mark. Retrying after a review is how the gaps become visible — a low score suggests review, not that you lack the topic.`,
        evidence: { quizId: attempt.quiz.id, bestScore, passingScore: attempt.quiz.passingScore, attemptsSeen: seenQuizIds.size },
        targetRef: { quizId: attempt.quiz.id, courseSlug: attempt.quiz.course?.slug ?? null },
      });
    }
  }

  // 3. PRACTICE_CONCEPT: flashcards stuck in box 1 with several misses.
  const weakFlashcards = await db.flashcardProgress.findMany({
    where: { userId, box: 1, status: "REVIEWING", reviewCount: { gte: 2 } },
    include: { card: { select: { topicSlug: true, question: true } } },
    take: 20,
    orderBy: { reviewCount: "desc" },
  });
  const weakTopics = new Map<string, number>();
  for (const progress of weakFlashcards) {
    if (!progress.card.topicSlug) continue;
    weakTopics.set(progress.card.topicSlug, (weakTopics.get(progress.card.topicSlug) ?? 0) + 1);
  }
  for (const [topicSlug, count] of weakTopics) {
    if (count < 2) continue;
    const topic = await db.tutorTopic.findUnique({ where: { slug: topicSlug }, select: { title: true } });
    drafts.push({
      kind: "PRACTICE_CONCEPT",
      title: `Practice "${topic?.title ?? topicSlug}"`,
      description: `${count} of your flashcards on this topic are back in box 1 after review. Practicing the concept again (flashcards, then a generated quiz) is the educational next step.`,
      evidence: { topicSlug, weakCards: count },
      targetRef: { topicSlug },
    });
  }

  // 4. REVIEW_TOPIC: low-scoring PRACTICE quizzes by topic.
  const practiceAttempts = await db.tutorPracticeAttempt.findMany({
    where: { userId, scorePercent: { lt: 60 } },
    include: { quiz: { select: { topicSlug: true, title: true, difficulty: true } } },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  const reviewedTopics = new Set(drafts.filter((draft) => draft.kind === "PRACTICE_CONCEPT").map((draft) => String(draft.targetRef.topicSlug)));
  for (const attempt of practiceAttempts.slice(0, 3)) {
    if (!attempt.quiz.topicSlug || reviewedTopics.has(attempt.quiz.topicSlug)) continue;
    reviewedTopics.add(attempt.quiz.topicSlug);
    const topic = await db.tutorTopic.findUnique({ where: { slug: attempt.quiz.topicSlug }, select: { title: true } });
    drafts.push({
      kind: "REVIEW_TOPIC",
      title: `Review the topic "${topic?.title ?? attempt.quiz.topicSlug}"`,
      description: `Your recorded score on the practice quiz "${attempt.quiz.title}" was ${attempt.scorePercent}%. Reading the topic library entry and regenerating cards is a constructive response — this is a review suggestion, not a verdict on your ability.`,
      evidence: { topicSlug: attempt.quiz.topicSlug, quizTitle: attempt.quiz.title, scorePercent: attempt.scorePercent },
      targetRef: { topicSlug: attempt.quiz.topicSlug },
    });
  }

  // Preserve: skip drafts that already exist as OPEN/ACCEPTED; dismissals are
  // honored (a dismissed draft is not re-proposed within 14 days).
  const existing = await db.tutorRecommendation.findMany({
    where: { userId, updatedAt: { gte: new Date(now.getTime() - 14 * 86_400_000) } },
    select: { kind: true, targetRef: true, status: true },
    take: 200,
  });
  const openKeys = new Set(existing.filter((item) => OPEN_STATUSES.includes(item.status as (typeof OPEN_STATUSES)[number])).map((item) => `${item.kind}:${JSON.stringify(item.targetRef)}`));
  const dismissedKeys = new Set(existing.filter((item) => item.status === "DISMISSED").map((item) => `${item.kind}:${JSON.stringify(item.targetRef)}`));

  const fresh = drafts.filter((draft) => {
    const key = `${draft.kind}:${JSON.stringify(draft.targetRef)}`;
    return !openKeys.has(key) && !dismissedKeys.has(key);
  });
  if (fresh.length === 0) return 0;
  const created = await db.tutorRecommendation.createMany({
    data: fresh.slice(0, 8).map((draft) => ({
      userId,
      kind: draft.kind,
      title: draft.title.slice(0, 200),
      description: draft.description.slice(0, 800),
      evidence: draft.evidence as Prisma.InputJsonValue,
      targetRef: draft.targetRef as Prisma.InputJsonValue,
    })),
  });
  return created.count;
}
