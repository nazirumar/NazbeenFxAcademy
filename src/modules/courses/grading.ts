import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { fail, ok, type ApiResult } from "@/types/api";
import { Prisma } from "@prisma/client";

/**
 * Quiz grading & attempt service.
 *
 * - Objective questions are graded SERVER-SIDE from the stored answer key;
 *   the client never receives `isCorrect` before submission.
 * - Attempts are started/submitted in transactions; duplicate submissions are
 *   impossible (status transition SUBMITTED/GRADED is terminal) and time
 *   limits are enforced with a server-side expiresAt.
 * - SHORT_ANSWER questions wait for instructor grading (requiresGrading),
 *   lowering the score until graded; the attempt then moves GRADED.
 */

export interface StudentAnswerInput {
  questionId: string;
  selectedOptionIds?: string[];
  textAnswer?: string;
  numericAnswer?: number;
}

export interface GradedQuestion {
  questionId: string;
  isCorrect: boolean | null;
  pointsAwarded: number;
  requiresGrading: boolean;
}

/** Pure grading of one question against the stored key — unit-tested. */
export function gradeQuestion(
  question: {
    id: string;
    type: string;
    points: number;
    numericAnswer: number | null;
    numericTolerance: number | null;
    options: { id: string; isCorrect: boolean }[];
  },
  answer: StudentAnswerInput,
): GradedQuestion {
  switch (question.type) {
    case "SINGLE_CHOICE":
    case "TRUE_FALSE": {
      const chosen = answer.selectedOptionIds?.[0];
      const correct = question.options.find((o) => o.isCorrect);
      const isCorrect = Boolean(chosen && correct && chosen === correct.id);
      return { questionId: question.id, isCorrect, pointsAwarded: isCorrect ? question.points : 0, requiresGrading: false };
    }
    case "MULTIPLE_CHOICE": {
      const selected = new Set(answer.selectedOptionIds ?? []);
      const correctIds = new Set(question.options.filter((o) => o.isCorrect).map((o) => o.id));
      const exact =
        selected.size === correctIds.size && [...correctIds].every((id) => selected.has(id));
      return { questionId: question.id, isCorrect: exact, pointsAwarded: exact ? question.points : 0, requiresGrading: false };
    }
    case "NUMERICAL": {
      if (
        question.numericAnswer === null ||
        !Number.isFinite(question.numericAnswer) ||
        answer.numericAnswer === undefined ||
        !Number.isFinite(answer.numericAnswer)
      ) {
        return { questionId: question.id, isCorrect: false, pointsAwarded: 0, requiresGrading: false };
      }
      const tolerance = Number.isFinite(question.numericTolerance ?? 0) ? Math.max(0, question.numericTolerance ?? 0) : 0;
      const isCorrect = Math.abs(answer.numericAnswer - question.numericAnswer) <= tolerance;
      return { questionId: question.id, isCorrect, pointsAwarded: isCorrect ? question.points : 0, requiresGrading: false };
    }
    case "SHORT_ANSWER":
      // Keyword/manual grading — recorded, awaiting the instructor.
      return { questionId: question.id, isCorrect: null, pointsAwarded: 0, requiresGrading: true };
    default:
      return { questionId: question.id, isCorrect: null, pointsAwarded: 0, requiresGrading: true };
  }
}

export interface QuizStartResult {
  attemptId: string;
  expiresAt: string | null;
  questions: {
    id: string;
    type: string;
    prompt: string;
    points: number;
    options: { id: string; text: string }[];
  }[];
}

/**
 * Starts a new attempt (or resumes the only allowed open one). Enforces the
 * attempt limit server-side and expires stale IN_PROGRESS attempts.
 */
export async function startQuizAttempt(
  userId: string,
  quizId: string,
): Promise<ApiResult<QuizStartResult>> {
  const quiz = await db.quiz.findUnique({
    where: { id: quizId },
    select: {
      id: true,
      courseId: true,
      lessonId: true,
      published: true,
      timeLimitMinutes: true,
      attemptLimit: true,
      randomizeQuestions: true,
      randomizeOptions: true,
      questions: {
        orderBy: { order: "asc" },
        select: {
          id: true,
          type: true,
          prompt: true,
          points: true,
          options: { orderBy: { order: "asc" }, select: { id: true, text: true } },
        },
      },
    },
  });
  if (!quiz || !quiz.published || quiz.questions.length === 0) {
    return fail("NOT_FOUND", "Assessment not available.");
  }

  // Authorization mirrors the lesson/course access engine: enrollment, active
  // premium entitlement or a course manager. Never trust browser parameters.
  const course = await db.course.findUnique({
    where: { id: quiz.courseId },
    select: { access: true, status: true },
  });
  if (!course || course.status !== "PUBLISHED") {
    return fail("NOT_FOUND", "Assessment not available.");
  }
  const viewer = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true, name: true, email: true, image: true,
      role: true, status: true, emailVerified: true, createdAt: true,
    },
  });
  if (!viewer) return fail("FORBIDDEN", "Not authorized to take this assessment.");

  const { hasMinimumRole } = await import("@/modules/auth/roles");
  const isManager = hasMinimumRole(viewer, "ADMIN") || viewer.role === "INSTRUCTOR";
  const { hasPremiumCourseAccess } = await import("@/modules/billing/entitlements");
  const hasPremium = await hasPremiumCourseAccess(userId);
  const enrollment = await db.courseEnrollment.findUnique({
    where: { userId_courseId: { userId, courseId: quiz.courseId } },
    select: { id: true, status: true },
  });
  const enrolled = enrollment && (enrollment.status === "ACTIVE" || enrollment.status === "COMPLETED");
  if (!isManager && !hasPremium && !enrolled) {
    return fail("FORBIDDEN", "Enroll in the course before taking assessments.");
  }

  const { resolveLessonAccess, resolveCourseAccess } = await import("@/modules/courses/access");
  const access = quiz.lessonId
    ? await resolveLessonAccess(viewer, quiz.lessonId)
    : await resolveCourseAccess(viewer, quiz.courseId, { requireEnrollment: true });
  if (!access.allowed) {
    return fail("FORBIDDEN", `Assessment not accessible (${access.reason}).`);
  }

  // Stale open attempts (abandoned) are expired when their deadline passed.
  const open = await db.quizAttempt.findFirst({
    where: { quizId, userId, status: "IN_PROGRESS" },
    orderBy: { startedAt: "desc" },
  });
  if (open && open.expiresAt && open.expiresAt <= new Date()) {
    await db.quizAttempt.update({ where: { id: open.id }, data: { status: "EXPIRED" } });
    open.status = "EXPIRED";
  }

  if (open && open.status === "IN_PROGRESS") {
    return ok({
      attemptId: open.id,
      expiresAt: open.expiresAt?.toISOString() ?? null,
      questions: prepareQuestions(quiz.questions, quiz.randomizeQuestions, quiz.randomizeOptions),
    });
  }

  const previousCount = await db.quizAttempt.count({
    where: { quizId, userId, status: { in: ["SUBMITTED", "GRADED"] } },
  });
  if (quiz.attemptLimit !== null && previousCount >= quiz.attemptLimit) {
    return fail("CONFLICT", "Attempt limit reached for this assessment.");
  }

  const expiresAt =
    quiz.timeLimitMinutes !== null
      ? new Date(Date.now() + quiz.timeLimitMinutes * 60_000)
      : null;

  const attempt = await db.quizAttempt.create({
    data: { quizId, userId, status: "IN_PROGRESS", expiresAt },
    select: { id: true, expiresAt: true },
  });

  return ok({
    attemptId: attempt.id,
    expiresAt: attempt.expiresAt?.toISOString() ?? null,
    questions: prepareQuestions(quiz.questions, quiz.randomizeQuestions, quiz.randomizeOptions),
  });
}

function prepareQuestions(
  questions: {
    id: string;
    type: string;
    prompt: string;
    points: number;
    options: { id: string; text: string }[];
  }[],
  randomizeQuestions: boolean,
  randomizeOptions: boolean,
): QuizStartResult["questions"] {
  let prepared = questions.map((q) => ({
    id: q.id,
    type: q.type,
    prompt: q.prompt,
    points: q.points,
    options: randomizeOptions
      ? shuffle([...q.options]).map((o) => ({ id: o.id, text: o.text }))
      : q.options,
  }));
  if (randomizeQuestions) prepared = shuffle(prepared);
  return prepared;
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const a = copy[i] as T;
    const b = copy[j] as T;
    copy[i] = b;
    copy[j] = a;
  }
  return copy;
}

export interface SubmitResult {
  attemptId: string;
  scorePercent: number | null;
  passed: boolean | null;
  status: "SUBMITTED" | "GRADED";
  awaitingManualGrading: number;
  results: {
    questionId: string;
    isCorrect: boolean | null;
    pointsAwarded: number;
    correctOptionIds?: string[];
    explanation?: string | null;
  }[];
}

/**
 * Submits the attempt: grades objective questions, persists answers, and
 * computes the score in ONE transaction. Duplicate submissions return the
 * original result instead of re-grading.
 */
export async function submitQuizAttempt(
  userId: string,
  attemptId: string,
  rawAnswers: unknown,
): Promise<ApiResult<SubmitResult>> {
  const attempt = await db.quizAttempt.findUnique({
    where: { id: attemptId },
    select: { id: true, quizId: true, userId: true, status: true, expiresAt: true },
  });
  if (!attempt || attempt.userId !== userId) {
    return fail("NOT_FOUND", "Attempt not found.");
  }
  if (attempt.status !== "IN_PROGRESS") {
    return fail("CONFLICT", "This attempt was already submitted.");
  }
  if (attempt.expiresAt && attempt.expiresAt < new Date()) {
    await db.quizAttempt.update({ where: { id: attempt.id }, data: { status: "EXPIRED" } });
    return fail("CONFLICT", "The time limit for this attempt expired before submission.");
  }

  const quiz = await db.quiz.findUnique({
    where: { id: attempt.quizId },
    select: {
      id: true,
      passingScore: true,
      showCorrectAnswers: true,
      questions: {
        select: {
          id: true,
          type: true,
          points: true,
          explanation: true,
          numericAnswer: true,
          numericTolerance: true,
          options: { select: { id: true, isCorrect: true } },
        },
      },
    },
  });
  if (!quiz) return fail("NOT_FOUND", "Assessment not found.");

  // Answers must reference THIS quiz's questions — anything else is dropped.
  const parsed = (rawAnswers as { answers?: StudentAnswerInput[] })?.answers;
  const byQuestion = new Map<string, StudentAnswerInput>();
  const validQuestionIds = new Set(quiz.questions.map((q) => q.id));
  for (const answer of Array.isArray(parsed) ? parsed : []) {
    if (answer && typeof answer.questionId === "string" && validQuestionIds.has(answer.questionId)) {
      byQuestion.set(answer.questionId, answer);
    }
  }

  const graded = await db.$transaction(async (tx) => {
    const current = await tx.quizAttempt.findUnique({
      where: { id: attempt.id },
      select: { status: true },
    });
    if (current?.status !== "IN_PROGRESS") {
      return { duplicate: true as const };
    }

    const results: SubmitResult["results"] = [];
    let pointsEarned = 0;
    let pointsTotal = 0;
    let awaitingManualGrading = 0;

    for (const question of quiz.questions) {
      pointsTotal += question.points;
      const rawAnswer = byQuestion.get(question.id) ?? { questionId: question.id };
      // Never persist or grade option IDs that are not part of this question.
      const validOptionIds = new Set(question.options.map((o) => o.id));
      const selectedOptionIds = Array.isArray(rawAnswer.selectedOptionIds)
        ? [...new Set(rawAnswer.selectedOptionIds.filter((id) => typeof id === "string" && validOptionIds.has(id)))].slice(0, 8)
        : [];
      const answer: StudentAnswerInput = {
        questionId: question.id,
        ...(question.options.length > 0 ? { selectedOptionIds } : {}),
        ...(question.type === "SHORT_ANSWER" && typeof rawAnswer.textAnswer === "string"
          ? { textAnswer: rawAnswer.textAnswer.slice(0, 4000) }
          : {}),
        ...(question.type === "NUMERICAL" && typeof rawAnswer.numericAnswer === "number" && Number.isFinite(rawAnswer.numericAnswer)
          ? { numericAnswer: rawAnswer.numericAnswer }
          : {}),
      };
      const result = gradeQuestion(question, answer);
      if (result.requiresGrading) awaitingManualGrading += 1;
      pointsEarned += result.pointsAwarded;

      await tx.quizAnswer.upsert({
        where: { attemptId_questionId: { attemptId: attempt.id, questionId: question.id } },
        update: {
          selectedOptionIds: answer.selectedOptionIds ?? Prisma.JsonNull,
          textAnswer: answer.textAnswer?.slice(0, 4000) ?? null,
          numericAnswer: answer.numericAnswer ?? null,
          isCorrect: result.isCorrect,
          pointsAwarded: result.pointsAwarded,
          requiresGrading: result.requiresGrading,
        },
        create: {
          attemptId: attempt.id,
          questionId: question.id,
          selectedOptionIds: answer.selectedOptionIds ?? Prisma.JsonNull,
          textAnswer: answer.textAnswer?.slice(0, 4000) ?? null,
          numericAnswer: answer.numericAnswer ?? null,
          isCorrect: result.isCorrect,
          pointsAwarded: result.pointsAwarded,
          requiresGrading: result.requiresGrading,
        },
      });

      results.push({
        questionId: question.id,
        isCorrect: result.isCorrect,
        pointsAwarded: result.pointsAwarded,
        correctOptionIds: quiz.showCorrectAnswers
          ? question.options.filter((o) => o.isCorrect).map((o) => o.id)
          : undefined,
        explanation: quiz.showCorrectAnswers ? question.explanation : null,
      });
    }

    const scorePercent = pointsTotal > 0 ? Math.round((pointsEarned / pointsTotal) * 100) : 0;
    const objectivePassed = scorePercent >= quiz.passingScore;
    // With pending manual grading the pass decision waits for the instructor.
    const passed = awaitingManualGrading > 0 ? null : objectivePassed;
    const status: "SUBMITTED" | "GRADED" = awaitingManualGrading > 0 ? "SUBMITTED" : "GRADED";

    await tx.quizAttempt.update({
      where: { id: attempt.id },
      data: {
        status,
        submittedAt: new Date(),
        scorePercent,
        passed,
      },
    });

    return {
      duplicate: false as const,
      payload: { attemptId: attempt.id, scorePercent, passed, status, awaitingManualGrading, results },
    };
  });

  if (graded.duplicate) {
    // Already submitted: return the stored result instead of re-grading.
    const stored = await db.quizAttempt.findUnique({
      where: { id: attempt.id },
      select: { scorePercent: true, passed: true, status: true },
    });
    return ok({
      attemptId: attempt.id,
      scorePercent: stored?.scorePercent ?? null,
      passed: stored?.passed ?? null,
      status: (stored?.status as SubmitResult["status"]) ?? "SUBMITTED",
      awaitingManualGrading: 0,
      results: [],
    });
  }

  // Phase 12 — XP + skill evidence + achievement hooks for PASSED quizzes
  // (idempotent; never breaks the grading flow).
  if (!graded.duplicate && graded.payload.passed === true) {
    try {
      const { awardXp } = await import("@/modules/learning/xp");
      const { recordActivityEvidence } = await import("@/modules/learning/skills");
      const { evaluateAchievements } = await import("@/modules/learning/achievements");
      const { refreshRecommendations } = await import("@/modules/learning/recommendations");
      const quizRow = await db.quiz.findUnique({
        where: { id: attempt.quizId },
        select: { title: true, course: { select: { title: true, category: { select: { name: true } } } } },
      });
      await awardXp({
        userId,
        eventType: "QUIZ_PASSED",
        sourceType: "quizAttempt",
        sourceId: attempt.id,
        reason: `Passed quiz: ${quizRow?.title ?? "quiz"} (${graded.payload.scorePercent}%)`,
      });
      if (quizRow) {
        const keywords = `${quizRow.title} ${quizRow.course.category?.name ?? ""}`.toLowerCase().split(/[^a-z]+/).filter((word) => word.length >= 4);
        await recordActivityEvidence({
          userId,
          evidenceType: "QUIZ_RESULT",
          sourceType: "quizAttempt",
          sourceId: attempt.id,
          result: String(graded.payload.scorePercent),
          scorePercent: graded.payload.scorePercent,
          keywords,
        });
      }
      await evaluateAchievements(userId);
      await refreshRecommendations(userId);
    } catch (error) {
      console.error("[phase12-hook] quiz XP/evidence failed", error);
    }
  }

  return ok(graded.payload);
}

/** Instructor grading of one SHORT_ANSWER answer. */
export async function gradeShortAnswer(
  graderId: string,
  answerId: string,
  isCorrect: boolean,
  pointsAwarded: number,
): Promise<ApiResult<{ attemptId: string; scorePercent: number; passed: boolean | null; status: string }>> {
  const answer = await db.quizAnswer.findUnique({
    where: { id: answerId },
    select: {
      id: true,
      attemptId: true,
      requiresGrading: true,
      question: { select: { points: true, quiz: { select: { courseId: true, passingScore: true } } } },
    },
  });
  if (!answer) return fail("NOT_FOUND", "Answer not found.");
  if (!answer.requiresGrading) return fail("CONFLICT", "This answer has already been graded.");

  // Ownership: the grader must be ADMIN+ or the assigned course instructor.
  const { hasPermission, hasMinimumRole } = await import("@/modules/auth/roles");
  const grader = await db.user.findUnique({ where: { id: graderId }, select: { role: true } });
  if (!grader) return fail("FORBIDDEN", "Not authorized.");
  if (!hasMinimumRole({ role: grader.role }, "ADMIN")) {
    const assignment = await db.courseInstructor.findFirst({
      where: { courseId: answer.question.quiz.courseId, userId: graderId },
      select: { id: true },
    });
    if (!assignment || !hasPermission(grader, "courses:manage")) {
      return fail("FORBIDDEN", "You are not the instructor of this course.");
    }
  }

  const result = await db.$transaction(async (tx) => {
    const updated = await tx.quizAnswer.update({
      where: { id: answerId },
      data: { isCorrect, pointsAwarded: Math.min(Math.max(pointsAwarded, 0), answer.question.points), requiresGrading: false },
      select: { attemptId: true },
    });
    const attempt = await tx.quizAttempt.findUnique({
      where: { id: updated.attemptId },
      select: { id: true, status: true },
    });
    if (!attempt) throw new Error("Attempt missing");

    const answers = await tx.quizAnswer.findMany({
      where: { attemptId: attempt.id },
      select: { pointsAwarded: true, requiresGrading: true },
    });
    const total = await tx.quizQuestion.aggregate({
      where: { quizId: (await tx.quizAttempt.findUnique({ where: { id: attempt.id }, select: { quizId: true } }))?.quizId ?? "" },
      _sum: { points: true },
    });
    const pointsTotal = total._sum.points ?? 0;
    const earned = answers.reduce((sum, a) => sum + a.pointsAwarded, 0);
    const scorePercent = pointsTotal > 0 ? Math.round((earned / pointsTotal) * 100) : 0;
    const stillPending = answers.some((a) => a.requiresGrading);
    const passingScore = answer.question.quiz.passingScore;
    const passed = stillPending ? null : scorePercent >= passingScore;
    const status = stillPending ? "SUBMITTED" : "GRADED";

    await tx.quizAttempt.update({
      where: { id: attempt.id },
      data: { scorePercent, passed, status },
    });
    return { attemptId: attempt.id, scorePercent, passed, status };
  });

  await writeAudit({
    actorId: graderId,
    action: "quiz.answer_graded",
    targetType: "quizAttempt",
    targetId: result.attemptId,
    metadata: { answerId, isCorrect, pointsAwarded, scorePercent: result.scorePercent },
  });

  // Certificate eligibility may have changed by the grading decision.
  const { issueCertificateIfEligible } = await import("@/modules/courses/progress");
  const attemptRow = await db.quizAttempt.findUnique({
    where: { id: result.attemptId },
    select: { userId: true, quiz: { select: { courseId: true } } },
  });
  if (attemptRow) {
    await issueCertificateIfEligible(attemptRow.userId, attemptRow.quiz.courseId);
  }

  return ok(result);
}
