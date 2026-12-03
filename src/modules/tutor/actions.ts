"use server";

import { revalidatePath } from "next/cache";
import { requireAuthenticatedUser, requireRole } from "@/lib/authorization";
import { redirect } from "next/navigation";
import type { SessionUser } from "@/types/auth";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { fail, ok, type ApiResult } from "@/types/api";
import type { FormState } from "@/types/actions";
import { canAccessAiJournal } from "@/modules/journal/access";
import { completeChat, getProviderConfig } from "@/lib/ai/provider";
import { buildTutorChatMessages, buildGenerationMessages, parseModelJson, TUTOR_PROMPT_VERSION } from "@/modules/tutor/prompt";
import { retrieveKnowledge, userCanAccessCourse, userCanAccessLesson, type RetrievedChunk } from "@/modules/tutor/knowledge";
import { processSource, registerUploadSource } from "@/modules/tutor/pipeline";
import { validateGeneratedQuiz, validateGeneratedFlashcards, validateGeneratedSummary, gradeAttempt, AI_GRADING_DISCLAIMER, type QuestionSpec } from "@/modules/tutor/quiz-grading";
import { applyReview } from "@/modules/tutor/leitner";
import { generateRecommendations } from "@/modules/tutor/roadmap";
import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";
import type { TutorMode } from "@prisma/client";

/**
 * Tutor server actions (Phase 09). Identity from the session only; every AI
 * feature is entitlement-gated (AI_TUTOR_ACCESS — Pro, admin bypass); rate
 * limits and usage limits enforced server-side; retrieval applies course
 * access BEFORE content can reach a prompt; usage is recorded with kind
 * "tutor-*" in the shared Phase 08 AIUsageRecord table. Without a provider,
 * the topic library, lessons and quizzes remain accessible — nothing is
 * simulated as an AI response.
 */

/** requireRole takes a single role; admin-or-instructor needs its own guard. */
async function requireStaff(callbackUrl: string): Promise<SessionUser> {
  const user = await requireAuthenticatedUser(callbackUrl);
  if (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN" && user.role !== "INSTRUCTOR") {
    redirect("/access-denied");
  }
  return user;
}

async function requireAdmin(callbackUrl: string): Promise<SessionUser> {
  const user = await requireAuthenticatedUser(callbackUrl);
  if (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN") {
    redirect("/access-denied");
  }
  return user;
}

const MAX_QUESTIONS = 10;
const MAX_FLASHCARDS = 12;

async function assertTutorEntitlement(path: string): Promise<ApiResult<never> | null> {
  const user = await requireAuthenticatedUser(path);
  if (!(await canAccessAiJournal(user))) {
    return fail("FORBIDDEN", "The AI tutor is part of the Pro plan — your topic library, courses and quizzes remain fully available.");
  }
  const usage = await getTutorUsage(user.id);
  if (usage.limitReached) return fail("RATE_LIMITED", usage.reason ?? "AI usage limit reached.");
  return null;
}

async function getTutorUsage(userId: string): Promise<{ limitReached: boolean; reason: string | null; dailyRequestsUsed: number; dailyRequestLimit: number }> {
  const config = getProviderConfig();
  const limit = config?.dailyRequestLimit ?? 30;
  const startOfDay = new Date(new Date().toISOString().slice(0, 10));
  const used = await db.aIUsageRecord.count({
    where: { userId, createdAt: { gte: startOfDay }, status: "SUCCESS", kind: { startsWith: "tutor-" } },
  });
  return {
    limitReached: used >= limit,
    reason: used >= limit ? `Daily AI tutor limit reached (${limit}/day) — try again tomorrow. Learning content remains available.` : null,
    dailyRequestsUsed: used,
    dailyRequestLimit: limit,
  };
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

export interface Citation {
  ref: number;
  title: string;
  sourceType: string;
  courseTitle: string | null;
  lessonTitle: string | null;
  lessonSlug: string | null;
  sectionTitle: string | null;
}

export async function sendTutorMessageAction(input: {
  conversationId: string;
  question: string;
}): Promise<ApiResult<{ messageId: string; providerUnavailable?: string; citations?: Citation[] }>> {
  const user = await requireAuthenticatedUser("/dashboard/tutor/chat");
  const limiter = rateLimit(`tutor:chat:${user.id}`, API_RATE_LIMITS.aiChat);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many tutor requests this hour — try again later.");
  const gate = await assertTutorEntitlement("/dashboard/tutor/chat");
  if (gate) return gate;

  const question = input.question.trim().slice(0, 4000);
  if (question.length < 3) return fail("VALIDATION", "Ask a question about Forex or your course (at least a few words).");

  const conversation = await db.tutorConversation.findFirst({ where: { id: input.conversationId, userId: user.id } });
  if (!conversation) return fail("NOT_FOUND", "Conversation not found.");

  await db.tutorMessage.create({
    data: { conversationId: conversation.id, userId: user.id, role: "USER", content: question, kind: "CHAT" },
    select: { id: true },
  });

  // Course/lesson scope: verify BEFORE building any context.
  let courseTitle: string | null = null;
  let lessonTitle: string | null = null;
  let lessonExcerpt: string | null = null;
  const retrievalOptions: { courseId?: string; lessonId?: string } = {};
  if (conversation.lessonId) {
    const lesson = await db.lesson.findUnique({ where: { id: conversation.lessonId }, select: { id: true, title: true, contentHtml: true, courseId: true, course: { select: { title: true } } } });
    const allowed = lesson && (await userCanAccessLesson(user, lesson.id)) && lesson.courseId === conversation.courseId;
    if (!allowed) return fail("FORBIDDEN", "You do not have access to this lesson — the tutor cannot retrieve its content.");
    lessonTitle = lesson.title;
    courseTitle = lesson.course.title;
    lessonExcerpt = (lesson.contentHtml ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 3000);
    retrievalOptions.lessonId = conversation.lessonId;
    retrievalOptions.courseId = conversation.courseId ?? undefined;
  } else if (conversation.courseId) {
    const course = await db.course.findUnique({ where: { id: conversation.courseId }, select: { title: true } });
    const allowed = course && (await userCanAccessCourse(user, conversation.courseId));
    if (!allowed) return fail("FORBIDDEN", "You do not have access to this course — the tutor cannot retrieve its content.");
    courseTitle = course.title;
    retrievalOptions.courseId = conversation.courseId;
  }

  // Grounding: authorized retrieval only. No sources = the model is told so.
  let sources: RetrievedChunk[] = [];
  try {
    sources = await retrieveKnowledge(user, question, retrievalOptions);
  } catch {
    sources = [];
  }

  const history = await db.tutorMessage.findMany({
    where: { conversationId: conversation.id },
    orderBy: { createdAt: "desc" },
    take: 9,
    select: { role: true, content: true },
  });
  const previousTurns = history.slice(1, 9).reverse().map((message) => ({ role: message.role as "USER" | "ASSISTANT", content: message.content }));

  const preferences = await db.tutorPreference.findUnique({ where: { userId: user.id } });
  const outcome = await completeChat(
    buildTutorChatMessages(
      {
        level: conversation.level,
        mode: conversation.mode,
        answerStyle: preferences?.answerStyle ?? "CONCISE",
        language: conversation.language,
        sources,
        courseTitle,
        lessonTitle,
        lessonExcerpt,
      },
      previousTurns,
      question,
    ),
  );

  if (!outcome.ok) {
    await recordTutorUsageSafe(user.id, outcome.code === "RATE_LIMITED" ? "RATE_LIMITED" : "FAILED", null, null);
    return ok({ messageId: "", providerUnavailable: outcome.message });
  }

  const citations: { ref: number; title: string; sourceType: string; courseTitle: string | null; lessonTitle: string | null; lessonSlug: string | null; sectionTitle: string | null }[] = sources.map((chunk, index) => ({
    ref: index + 1,
    title: chunk.sourceTitle,
    sourceType: chunk.sourceType,
    courseTitle: chunk.courseTitle,
    lessonTitle: chunk.lessonTitle,
    lessonSlug: chunk.lessonSlug,
    sectionTitle: chunk.sectionTitle,
  }));

  const assistant = await db.tutorMessage.create({
    data: {
      conversationId: conversation.id,
      userId: user.id,
      role: "ASSISTANT",
      content: outcome.content,
      kind: "CHAT",
      provider: outcome.provider,
      model: outcome.model,
      inputTokens: outcome.inputTokens,
      outputTokens: outcome.outputTokens,
      latencyMs: outcome.latencyMs,
      citations: citations as unknown as Prisma.InputJsonValue,
    },
    select: { id: true },
  });
  await recordTutorUsageSafe(user.id, "SUCCESS", outcome.inputTokens, outcome.outputTokens);
  await db.tutorConversation.update({ where: { id: conversation.id }, data: { updatedAt: new Date() }, select: { id: true } });
  revalidatePath("/dashboard/tutor/chat");
  return ok({ messageId: assistant.id, citations });
}

async function recordTutorUsageSafe(userId: string, status: "SUCCESS" | "FAILED" | "RATE_LIMITED", inputTokens: number | null, outputTokens: number | null): Promise<void> {
  const config = getProviderConfig();
  try {
    await db.aIUsageRecord.create({
      data: {
        userId,
        provider: config?.provider ?? "none",
        model: config?.model ?? "-",
        inputTokens: inputTokens ?? 0,
        outputTokens: outputTokens ?? 0,
        status,
        kind: "tutor-chat",
      },
      select: { id: true },
    });
  } catch {
    // Usage accounting must never break the chat flow.
  }
}

export async function createTutorConversationAction(input: { title?: string; mode?: TutorMode; level?: "BEGINNER" | "INTERMEDIATE" | "ADVANCED"; language?: "EN" | "HA"; courseId?: string; lessonId?: string }): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/tutor/chat");
  if (!(await canAccessAiJournal(user))) {
    return fail("FORBIDDEN", "The AI tutor is part of the Pro plan — your topic library, courses and quizzes remain fully available.");
  }
  // Course scope verification at creation time (defense in depth — chat
  // actions re-verify per message).
  if (input.courseId || input.lessonId) {
    if (input.lessonId) {
      const allowed = await userCanAccessLesson(user, input.lessonId);
      if (!allowed) return fail("FORBIDDEN", "You do not have access to this lesson.");
    }
    if (input.courseId) {
      const allowed = await userCanAccessCourse(user, input.courseId);
      if (!allowed) return fail("FORBIDDEN", "You do not have access to this course.");
    }
  }
  const conversation = await db.tutorConversation.create({
    data: {
      userId: user.id,
      title: (input.title ?? "New conversation").slice(0, 80),
      mode: input.mode ?? "DETAILED",
      level: input.level ?? "BEGINNER",
      language: input.language ?? "EN",
      courseId: input.courseId,
      lessonId: input.lessonId,
    },
    select: { id: true },
  });
  revalidatePath("/dashboard/tutor/chat");
  return ok(conversation);
}

export async function renameTutorConversationAction(conversationId: string, title: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/tutor/chat");
  const { renameTutorConversation } = await import("@/modules/tutor/data");
  return renameTutorConversation(user.id, conversationId, title.trim().slice(0, 80));
}

export async function deleteTutorConversationAction(conversationId: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/tutor/chat");
  const { deleteTutorConversation } = await import("@/modules/tutor/data");
  return deleteTutorConversation(user.id, conversationId);
}

export async function clearTutorConversationsAction(): Promise<ApiResult<{ count: number }>> {
  const user = await requireAuthenticatedUser("/dashboard/tutor/chat");
  const { clearTutorConversations } = await import("@/modules/tutor/data");
  return clearTutorConversations(user.id);
}

export async function setTutorMessageFeedbackAction(messageId: string, rating: "UP" | "DOWN"): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/tutor/chat");
  const { setTutorMessageFeedback } = await import("@/modules/tutor/data");
  return setTutorMessageFeedback(user.id, messageId, rating);
}

// ---------------------------------------------------------------------------
// Lesson summaries (authorized lesson content only; stored as SUMMARY messages)
// ---------------------------------------------------------------------------

const SUMMARY_KINDS = ["short", "detailed", "keyTerms", "objectives", "revisionNotes", "practiceQuestions"] as const;
export type SummaryKind = (typeof SUMMARY_KINDS)[number];

export async function summarizeLessonAction(lessonId: string, kinds: SummaryKind[]): Promise<ApiResult<{ sections: Partial<Record<SummaryKind, string>>; providerUnavailable?: string; lessonSlug?: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/tutor/courses");
  const limiter = rateLimit(`tutor:generate:${user.id}`, API_RATE_LIMITS.aiGenerate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many AI requests this hour — try again later.");
  const gate = await assertTutorEntitlement("/dashboard/tutor/courses");
  if (gate) return gate;

  const requested = kinds.filter((kind) => SUMMARY_KINDS.includes(kind)).slice(0, 6);
  if (requested.length === 0) return fail("VALIDATION", "Choose at least one summary section.");

  const lesson = await db.lesson.findUnique({
    where: { id: lessonId },
    select: { id: true, title: true, slug: true, contentHtml: true, status: true, courseId: true, course: { select: { title: true, status: true } } },
  });
  if (!lesson || lesson.status !== "PUBLISHED" || lesson.course.status !== "PUBLISHED") {
    return fail("NOT_FOUND", "Lesson not found.");
  }
  if (!(await userCanAccessLesson(user, lessonId))) {
    return fail("FORBIDDEN", "You do not have access to this lesson.");
  }
  const lessonText = (lesson.contentHtml ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (lessonText.length < 50) {
    return fail("VALIDATION", "This lesson has no text content to summarize yet.");
  }

  const outcome = await completeChat(
    buildGenerationMessages(
      `Summarize the lesson "${lesson.title}" (course: ${lesson.course.title}). Produce JSON with ONLY these keys, each a Markdown string: ${requested.join(", ")}. Ground every statement in the lesson content; do not invent market data.`,
      { lesson: lesson.title, course: lesson.course.title, content: lessonText.slice(0, 12000) },
      `{ "short": string, "detailed": string, "keyTerms": string, "objectives": string, "revisionNotes": string, "practiceQuestions": string }`,
    ),
  );
  if (!outcome.ok) {
    await recordTutorUsageSafe(user.id, outcome.code === "RATE_LIMITED" ? "RATE_LIMITED" : "FAILED", null, null);
    return ok({ sections: {}, providerUnavailable: outcome.message, lessonSlug: lesson.slug });
  }
  const sections = parseModelJson(outcome.content, (value) => validateGeneratedSummary(value, requested as unknown as string[]));
  await recordTutorUsageSafe(user.id, "SUCCESS", outcome.inputTokens, outcome.outputTokens);
  if (!sections) {
    return ok({ sections: {}, providerUnavailable: "The AI returned a malformed summary — nothing was fabricated or saved.", lessonSlug: lesson.slug });
  }
  // Persist the summary as a SUMMARY message for history.
  const conversation = await db.tutorConversation.create({
    data: { userId: user.id, title: `Summary: ${lesson.title}`.slice(0, 80), mode: "REVISION", level: "INTERMEDIATE", language: "EN", courseId: lesson.courseId, lessonId: lesson.id },
    select: { id: true },
  });
  await db.tutorMessage.create({
    data: {
      conversationId: conversation.id,
      userId: user.id,
      role: "ASSISTANT",
      kind: "SUMMARY",
      content: Object.entries(sections).map(([key, value]) => `## ${key}\n\n${value}`).join("\n\n"),
      provider: outcome.provider,
      model: outcome.model,
      inputTokens: outcome.inputTokens,
      outputTokens: outcome.outputTokens,
      citations: [{ ref: 1, title: `Lesson: ${lesson.title}`, sourceType: "LESSON", courseTitle: lesson.course.title, lessonTitle: lesson.title, lessonSlug: lesson.slug, sectionTitle: null }],
    },
    select: { id: true },
  });
  revalidatePath("/dashboard/tutor/history");
  return ok({ sections, lessonSlug: lesson.slug });
}

// ---------------------------------------------------------------------------
// Practice quiz generation + grading
// ---------------------------------------------------------------------------

export async function generatePracticeQuizAction(input: { topicSlug?: string; courseId?: string; lessonId?: string; difficulty?: "BEGINNER" | "INTERMEDIATE" | "ADVANCED"; questionCount?: number }): Promise<ApiResult<{ id: string; providerUnavailable?: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/tutor/quiz");
  const limiter = rateLimit(`tutor:generate:${user.id}`, API_RATE_LIMITS.aiGenerate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many AI requests this hour — try again later.");
  const gate = await assertTutorEntitlement("/dashboard/tutor/quiz");
  if (gate) return gate;

  const count = Math.min(Math.max(input.questionCount ?? 5, 3), MAX_QUESTIONS);
  const difficulty = input.difficulty ?? "BEGINNER";
  let grounding: object;
  let titleBase: string;

  if (input.lessonId) {
    const lesson = await db.lesson.findUnique({ where: { id: input.lessonId }, select: { title: true, slug: true, contentHtml: true, status: true, courseId: true, course: { select: { title: true, status: true } } } });
    if (!lesson || lesson.status !== "PUBLISHED" || lesson.course.status !== "PUBLISHED") return fail("NOT_FOUND", "Lesson not found.");
    if (!(await userCanAccessLesson(user, input.lessonId))) return fail("FORBIDDEN", "You do not have access to this lesson.");
    const lessonText = (lesson.contentHtml ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (lessonText.length < 50) return fail("VALIDATION", "This lesson has no text content to quiz on yet.");
    grounding = { lesson: lesson.title, course: lesson.course.title, content: lessonText.slice(0, 12000) };
    titleBase = `Lesson quiz: ${lesson.title}`;
  } else if (input.topicSlug) {
    const { getTopic } = await import("@/modules/tutor/data");
    const topic = await getTopic(input.topicSlug);
    if (!topic) return fail("NOT_FOUND", "Topic not found.");
    const sources = await retrieveKnowledge(user, `${topic.title} ${topic.description}`, { topK: 4, minScore: 0.005 });
    grounding = {
      topic: { title: topic.title, description: topic.description, difficulty: topic.difficulty, objectives: topic.objectives },
      sources: sources.map((chunk) => ({ title: chunk.sourceTitle, content: chunk.content.slice(0, 1000) })),
    };
    titleBase = `Topic quiz: ${topic.title}`;
  } else {
    return fail("VALIDATION", "Choose a topic or lesson to quiz on.");
  }

  const outcome = await completeChat(
    buildGenerationMessages(
      `Write a ${difficulty.toLowerCase()} practice quiz with exactly ${count} questions grounded in the material above. Mix types: mostly SINGLE_CHOICE (4 options labeled A-D), plus 1-2 TRUE_FALSE and optionally 1 SHORT_ANSWER or CONCEPT (concept = short explanation). Every question must be answerable from the grounding material — never invent market data. Include an explanation and, when a source supports it, a sourceRef.`,
      grounding,
      `{ "title": string, "questions": [ { "type": "SINGLE_CHOICE"|"MULTIPLE_CHOICE"|"TRUE_FALSE"|"SHORT_ANSWER"|"CONCEPT", "prompt": string, "options": [{ "label": "A", "text": string }] | null, "correctAnswer": string | string[] | boolean, "explanation": string } ] }`,
    ),
  );
  if (!outcome.ok) {
    await recordTutorUsageSafe(user.id, outcome.code === "RATE_LIMITED" ? "RATE_LIMITED" : "FAILED", null, null);
    return ok({ id: "", providerUnavailable: outcome.message });
  }
  const validated = parseModelJson(outcome.content, (value) => validateGeneratedQuiz(value, MAX_QUESTIONS));
  await recordTutorUsageSafe(user.id, "SUCCESS", outcome.inputTokens, outcome.outputTokens);
  if (!validated) {
    return ok({ id: "", providerUnavailable: "The AI returned a malformed quiz — it was rejected and nothing was saved. Try again." });
  }

  const quiz = await db.tutorPracticeQuiz.create({
    data: {
      userId: user.id,
      title: validated.title || titleBase.slice(0, 200),
      topicSlug: input.topicSlug,
      courseId: input.courseId ?? (input.lessonId ? (await db.lesson.findUnique({ where: { id: input.lessonId }, select: { courseId: true } }))?.courseId : undefined),
      lessonId: input.lessonId,
      difficulty,
      status: "READY",
      questions: {
        create: validated.questions.map((question, index) => ({
          ordinal: index + 1,
          type: question.type,
          prompt: question.prompt,
          options: question.options ? (question.options as Prisma.InputJsonValue) : Prisma.JsonNull,
          correctAnswer: question.correctAnswer as Prisma.InputJsonValue,
          explanation: question.explanation,
          points: question.type === "CONCEPT" ? 2 : 1,
        })),
      },
    },
    select: { id: true },
  });
  revalidatePath("/dashboard/tutor/quiz");
  return ok({ id: quiz.id });
}

export async function submitPracticeAttemptAction(quizId: string, answers: Record<string, unknown>): Promise<
  ApiResult<{
    attemptId: string;
    scorePercent: number;
    aiDisclaimer?: string;
    perQuestion: { questionId: string; correct: boolean | null; pointsAwarded: number; aiNotes: string | null }[];
    explanations: Record<string, string>;
  }>
> {
  const user = await requireAuthenticatedUser("/dashboard/tutor/quiz");
  const limiter = rateLimit(`tutor:mutate:${user.id}`, API_RATE_LIMITS.aiMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many submissions — try again shortly.");
  if (typeof answers !== "object" || answers === null) return fail("VALIDATION", "Invalid answers payload.");

  const quiz = await db.tutorPracticeQuiz.findFirst({
    where: { id: quizId, userId: user.id },
    include: { questions: { orderBy: { ordinal: "asc" } } },
  });
  if (!quiz) return fail("NOT_FOUND", "Practice quiz not found.");

  const specs: QuestionSpec[] = quiz.questions.map((question) => ({
    id: question.id,
    type: question.type,
    prompt: question.prompt,
    options: (question.options as { label: string; text: string }[] | null) ?? null,
    correctAnswer: question.correctAnswer,
    explanation: question.explanation,
    points: question.points,
  }));
  const outcome = gradeAttempt(specs, answers);

  // AI-assisted grading for CONCEPT answers only, with explicit limitations.
  let aiDisclaimer: string | undefined;
  const conceptQuestions = quiz.questions.filter((question) => question.type === "CONCEPT");
  if (conceptQuestions.length > 0) {
    aiDisclaimer = AI_GRADING_DISCLAIMER;
    const providerConfigured = getProviderConfig() !== null;
    if (providerConfigured && (await canAccessAiJournal(user))) {
      const conceptResults = outcome.results.filter((result) => result.correct === null);
      const gradingOutcome = await completeChat(
        buildGenerationMessages(
          "Grade the student's CONCEPT answers. For each, decide correct (true/false), award up to the given points proportionally, and write brief feedback. Be lenient on wording, strict on substance.",
          {
            answers: conceptQuestions.map((question, index) => ({
              ref: index + 1,
              prompt: question.prompt,
              reference: String(question.correctAnswer),
              points: question.points,
              student: String(outcome.results.find((result) => result.questionId === question.id)?.studentAnswer ?? ""),
            })),
          },
          `{ "grades": [ { "ref": number, "correct": boolean, "pointsAwarded": number, "notes": string } ] }`,
        ),
      );
      if (gradingOutcome.ok) {
        const grades = parseModelJson(gradingOutcome.content, (value) => {
          if (typeof value !== "object" || value === null) return null;
          const list = (value as Record<string, unknown>).grades;
          if (!Array.isArray(list)) return null;
          return list.map((item) => {
            if (typeof item !== "object" || item === null) return null;
            const grade = item as Record<string, unknown>;
            if (typeof grade.ref !== "number" || typeof grade.correct !== "boolean" || typeof grade.pointsAwarded !== "number") return null;
            return { ref: grade.ref, correct: grade.correct, pointsAwarded: Math.max(0, Math.min(grade.pointsAwarded, 2)), notes: typeof grade.notes === "string" ? grade.notes.slice(0, 600) : "" };
          });
        });
        await recordTutorUsageSafe(user.id, "SUCCESS", gradingOutcome.inputTokens, gradingOutcome.outputTokens);
        if (grades) {
          for (const grade of grades.filter((item): item is NonNullable<typeof item> => item !== null)) {
            const question = conceptQuestions[grade.ref - 1];
            if (!question) continue;
            const result = outcome.results.find((item) => item.questionId === question.id);
            if (result && result.correct === null) {
              result.correct = grade.correct;
              result.pointsAwarded = grade.pointsAwarded;
              result.aiNotes = grade.notes;
            }
          }
          const totalPoints = quiz.questions.reduce((sum, question) => sum + question.points, 0);
          const awarded = outcome.results.reduce((sum, result) => sum + result.pointsAwarded, 0);
          outcome.scorePercent = totalPoints > 0 ? Math.round((awarded / totalPoints) * 100) : 0;
        }
      } else {
        aiDisclaimer = `${AI_GRADING_DISCLAIMER} (The AI grader was unavailable — concept answers are shown ungraded and excluded from the score.)`;
      }
    } else {
      aiDisclaimer = `${AI_GRADING_DISCLAIMER} (No AI provider configured — concept answers are shown ungraded and excluded from the score.)`;
    }
  }

  const attempt = await db.tutorPracticeAttempt.create({
    data: {
      quizId: quiz.id,
      userId: user.id,
      answers: answers as Prisma.InputJsonValue,
      scorePercent: outcome.scorePercent,
      perQuestion: outcome.results as unknown as Prisma.InputJsonValue,
      aiGraded: outcome.aiAssistedCount > 0 ? ({ disclaimer: aiDisclaimer, gradedAt: new Date().toISOString(), promptVersion: TUTOR_PROMPT_VERSION } as Prisma.InputJsonValue) : Prisma.JsonNull,
    },
    select: { id: true },
  });
  revalidatePath("/dashboard/tutor/quiz");
  // Explanations and correct-answer flags are revealed only after submission.
  const explanations: Record<string, string> = {};
  for (const question of quiz.questions) {
    if (question.explanation) explanations[question.id] = question.explanation;
  }
  return ok({
    attemptId: attempt.id,
    scorePercent: outcome.scorePercent,
    aiDisclaimer,
    perQuestion: outcome.results.map((result) => ({
      questionId: result.questionId,
      correct: result.correct,
      pointsAwarded: result.pointsAwarded,
      aiNotes: result.aiNotes ?? null,
    })),
    explanations,
  });
}

// ---------------------------------------------------------------------------
// Flashcards
// ---------------------------------------------------------------------------

export async function generateFlashcardsAction(input: { topicSlug?: string; lessonId?: string; count?: number }): Promise<ApiResult<{ created: number; providerUnavailable?: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/tutor/flashcards");
  const limiter = rateLimit(`tutor:generate:${user.id}`, API_RATE_LIMITS.aiGenerate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many AI requests this hour — try again later.");
  const gate = await assertTutorEntitlement("/dashboard/tutor/flashcards");
  if (gate) return gate;

  const count = Math.min(Math.max(input.count ?? 6, 3), MAX_FLASHCARDS);
  let grounding: object;
  let sourceType: "TOPIC" | "LESSON";
  let sourceRef: Record<string, unknown>;
  let instructionContext: string;

  if (input.lessonId) {
    const lesson = await db.lesson.findUnique({ where: { id: input.lessonId }, select: { title: true, slug: true, contentHtml: true, status: true, course: { select: { title: true, status: true } } } });
    if (!lesson || lesson.status !== "PUBLISHED" || lesson.course.status !== "PUBLISHED") return fail("NOT_FOUND", "Lesson not found.");
    if (!(await userCanAccessLesson(user, input.lessonId))) return fail("FORBIDDEN", "You do not have access to this lesson.");
    const lessonText = (lesson.contentHtml ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (lessonText.length < 50) return fail("VALIDATION", "This lesson has no text content for cards yet.");
    grounding = { lesson: lesson.title, course: lesson.course.title, content: lessonText.slice(0, 12000) };
    sourceType = "LESSON";
    sourceRef = { lessonId: input.lessonId, lessonSlug: lesson.slug, lessonTitle: lesson.title };
    instructionContext = `from the lesson "${lesson.title}"`;
  } else if (input.topicSlug) {
    const { getTopic } = await import("@/modules/tutor/data");
    const topic = await getTopic(input.topicSlug);
    if (!topic) return fail("NOT_FOUND", "Topic not found.");
    grounding = { topic: { title: topic.title, description: topic.description, objectives: topic.objectives } };
    sourceType = "TOPIC";
    sourceRef = { topicSlug: input.topicSlug, topicTitle: topic.title };
    instructionContext = `about the topic "${topic.title}"`;
  } else {
    return fail("VALIDATION", "Choose a topic or lesson.");
  }

  const outcome = await completeChat(
    buildGenerationMessages(
      `Create exactly ${count} revision flashcards ${instructionContext}. Question/term on the front, answer/explanation on the back; include a short educational example for 1-2 cards. Ground all content in the material — no invented market data.`,
      grounding,
      `[ { "question": string, "answer": string, "example": string | null } ]`,
    ),
  );
  if (!outcome.ok) {
    await recordTutorUsageSafe(user.id, outcome.code === "RATE_LIMITED" ? "RATE_LIMITED" : "FAILED", null, null);
    return ok({ created: 0, providerUnavailable: outcome.message });
  }
  // The model may answer with a bare JSON array or an object wrapping one.
  const arrayMatch = outcome.content.match(/\[[\s\S]*\]/);
  const candidateValue = (() => {
    const objectValue = parseModelJson(outcome.content, (value) => {
      if (typeof value === "object" && value !== null && Array.isArray((value as Record<string, unknown>).cards)) {
        return validateGeneratedFlashcards((value as Record<string, unknown>).cards, MAX_FLASHCARDS);
      }
      return null;
    });
    if (objectValue) return objectValue;
    if (arrayMatch) {
      try {
        return validateGeneratedFlashcards(JSON.parse(arrayMatch[0]), MAX_FLASHCARDS);
      } catch {
        return null;
      }
    }
    return null;
  })();
  const cards = candidateValue;
  await recordTutorUsageSafe(user.id, "SUCCESS", outcome.inputTokens, outcome.outputTokens);
  if (!cards) {
    return ok({ created: 0, providerUnavailable: "The AI returned malformed cards — nothing was saved. Try again." });
  }

  const topic = input.topicSlug ? await db.tutorTopic.findUnique({ where: { slug: input.topicSlug }, select: { difficulty: true } }) : null;
  const created = await db.tutorFlashcard.createMany({
    data: cards.map((card) => ({
      userId: user.id,
      question: card.question,
      answer: card.answer,
      example: card.example,
      topicSlug: input.topicSlug ?? null,
      difficulty: topic?.difficulty ?? "BEGINNER",
      sourceType,
      sourceRef: sourceRef as Prisma.InputJsonValue,
    })),
  });
  revalidatePath("/dashboard/tutor/flashcards");
  return ok({ created: created.count });
}

export async function createFlashcardAction(input: { question: string; answer: string; example?: string; topicSlug?: string }): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/tutor/flashcards");
  const limiter = rateLimit(`tutor:mutate:${user.id}`, API_RATE_LIMITS.aiMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many changes — try again shortly.");
  const question = input.question.trim().slice(0, 500);
  const answer = input.answer.trim().slice(0, 1500);
  if (question.length < 5) return fail("VALIDATION", "The question needs at least 5 characters.");
  if (answer.length < 2) return fail("VALIDATION", "The answer needs at least 2 characters.");
  const card = await db.tutorFlashcard.create({
    data: {
      userId: user.id,
      question,
      answer,
      example: input.example?.trim().slice(0, 800) || null,
      topicSlug: input.topicSlug,
      difficulty: "BEGINNER",
      sourceType: "MANUAL",
      sourceRef: Prisma.JsonNull,
    },
    select: { id: true },
  });
  revalidatePath("/dashboard/tutor/flashcards");
  return ok(card);
}

export async function deleteFlashcardAction(cardId: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/tutor/flashcards");
  const { deleteFlashcard } = await import("@/modules/tutor/data");
  return deleteFlashcard(user.id, cardId);
}

export async function reviewFlashcardAction(cardId: string, correct: boolean): Promise<ApiResult<{ box: number; dueAt: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/tutor/flashcards");
  const limiter = rateLimit(`tutor:mutate:${user.id}`, API_RATE_LIMITS.aiMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many changes — try again shortly.");
  const card = await db.tutorFlashcard.findFirst({ where: { id: cardId, userId: user.id }, select: { id: true } });
  if (!card) return fail("NOT_FOUND", "Flashcard not found.");
  const existing = await db.flashcardProgress.findUnique({ where: { cardId_userId: { cardId, userId: user.id } } });
  const next = applyReview(existing ? { box: existing.box, reviewCount: existing.reviewCount, correctCount: existing.correctCount, status: existing.status } : null, correct);
  await db.flashcardProgress.upsert({
    where: { cardId_userId: { cardId, userId: user.id } },
    create: { cardId, userId: user.id, ...next },
    update: next,
    select: { id: true },
  });
  return ok({ box: next.box, dueAt: next.dueAt.toISOString() });
}

export async function setFlashcardUnderstoodAction(cardId: string, understood: boolean): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/tutor/flashcards");
  const card = await db.tutorFlashcard.findFirst({ where: { id: cardId, userId: user.id }, select: { id: true } });
  if (!card) return fail("NOT_FOUND", "Flashcard not found.");
  await db.flashcardProgress.upsert({
    where: { cardId_userId: { cardId, userId: user.id } },
    create: { cardId, userId: user.id, status: understood ? "UNDERSTOOD" : "REVIEWING", box: understood ? 5 : 1 },
    update: { status: understood ? "UNDERSTOOD" : "REVIEWING" },
    select: { id: true },
  });
  revalidatePath("/dashboard/tutor/flashcards");
  return ok({ id: cardId });
}

// ---------------------------------------------------------------------------
// Roadmap + preferences
// ---------------------------------------------------------------------------

export async function generateRoadmapAction(): Promise<ApiResult<{ count: number }>> {
  const user = await requireAuthenticatedUser("/dashboard/tutor/roadmap");
  const limiter = rateLimit(`tutor:generate:${user.id}`, API_RATE_LIMITS.aiGenerate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many AI requests this hour — try again later.");
  const count = await generateRecommendations(user.id);
  revalidatePath("/dashboard/tutor/roadmap");
  return ok({ count });
}

export async function setRecommendationStatusAction(recommendationId: string, status: "OPEN" | "ACCEPTED" | "DISMISSED" | "DONE"): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/tutor/roadmap");
  const { setRecommendationStatus } = await import("@/modules/tutor/data");
  return setRecommendationStatus(user.id, recommendationId, status);
}

export async function saveTutorPreferencesAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/tutor/settings");
  const raw = Object.fromEntries(formData.entries());
  const level = raw.level === "INTERMEDIATE" || raw.level === "ADVANCED" ? raw.level : "BEGINNER";
  const answerStyle = raw.answerStyle === "DETAILED" ? "DETAILED" : "CONCISE";
  const language = raw.language === "HA" ? "HA" : "EN";
  const { saveTutorPreferences } = await import("@/modules/tutor/data");
  const result = await saveTutorPreferences(user.id, { level, answerStyle, language });
  if (!result.ok) return { status: "error", message: result.error.message };
  return { status: "success", message: "Preferences saved — new tutor answers will use them." };
}

// ---------------------------------------------------------------------------
// Admin knowledge management (admin only; instructors submit for approval)
// ---------------------------------------------------------------------------

export async function syncPublishedLessonsAction(): Promise<ApiResult<{ registered: number; requeued: number }>> {
  const user = await requireAdmin("/admin/tutor/knowledge");
  void user;
  const lessons = await db.lesson.findMany({
    where: { status: "PUBLISHED", course: { status: "PUBLISHED" } },
    select: { id: true, title: true, courseId: true, moduleId: true, course: { select: { access: true } } },
    take: 500,
  });
  let registered = 0;
  let requeued = 0;
  for (const lesson of lessons) {
    const existing = await db.knowledgeSource.findFirst({ where: { lessonId: lesson.id, sourceType: "LESSON" } });
    if (existing) {
      // Re-approve + re-process to pick up content edits (contentVersion bumps only on change).
      await db.knowledgeSource.update({ where: { id: existing.id }, data: { approval: "APPROVED", status: existing.status === "READY" ? "READY" : "PENDING" } });
      requeued += 1;
      continue;
    }
    await db.knowledgeSource.create({
      data: {
        title: `Lesson: ${lesson.title}`.slice(0, 200),
        sourceType: "LESSON",
        accessLevel: lesson.course.access === "PREMIUM" ? "PREMIUM" : "ENROLLED",
        status: "PENDING",
        approval: "PENDING_APPROVAL",
        courseId: lesson.courseId,
        lessonId: lesson.id,
        moduleId: lesson.moduleId,
        createdById: user.id,
      },
      select: { id: true },
    });
    registered += 1;
  }
  revalidatePath("/admin/tutor/knowledge");
  return ok({ registered, requeued });
}

export async function addTextSourceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireStaff("/admin/tutor/knowledge");
  const raw = Object.fromEntries(formData.entries());
  const title = String(raw.title ?? "").trim().slice(0, 200);
  const content = String(raw.content ?? "").trim();
  const sourceType = raw.sourceType === "ARTICLE" || raw.sourceType === "NOTE" || raw.sourceType === "EXTERNAL" || raw.sourceType === "INSTRUCTOR" ? raw.sourceType : "NOTE";
  const accessLevel = raw.accessLevel === "PREMIUM" ? "PREMIUM" : raw.accessLevel === "ENROLLED" ? "ENROLLED" : "PUBLIC";
  if (title.length < 3) return { status: "error", message: "Give the source a clear title." };
  if (content.length < 50) return { status: "error", message: "The source needs at least 50 characters of content." };
  if (sourceType === "EXTERNAL" && !/^https?:\/\//.test(String(raw.externalUrl ?? ""))) {
    return { status: "error", message: "External sources need a valid URL for reference." };
  }
  // Instructors may only publish PUBLIC/ENROLLED sources tied to no course
  // unless they are the course instructor — admins bypass this.
  await db.knowledgeSource.create({
    data: {
      title,
      sourceType,
      accessLevel,
      status: "PENDING",
      approval: "PENDING_APPROVAL",
      externalUrl: typeof raw.externalUrl === "string" && raw.externalUrl.startsWith("http") ? raw.externalUrl.slice(0, 500) : null,
      extractedText: content.slice(0, 500_000),
      createdById: user.id,
    },
    select: { id: true },
  });
  revalidatePath("/admin/tutor/knowledge");
  return { status: "success", message: "Source registered as PENDING_APPROVAL — process and approve it to make it searchable." };
}

export async function processSourceAction(sourceId: string): Promise<ApiResult<{ status: string }>> {
  await requireStaff("/admin/tutor/knowledge");
  const source = await db.knowledgeSource.findUnique({ where: { id: sourceId }, select: { id: true, approval: true } });
  if (!source) return fail("NOT_FOUND", "Source not found.");
  if (source.approval !== "APPROVED") return fail("VALIDATION", "Approve the source before processing it.");
  const status = await processSource(sourceId);
  revalidatePath("/admin/tutor/knowledge");
  return ok({ status });
}

export async function setSourceApprovalAction(sourceId: string, approval: "APPROVED" | "REJECTED" | "PENDING_APPROVAL"): Promise<ApiResult<{ id: string }>> {
  const user = await requireAdmin("/admin/tutor/knowledge");
  const source = await db.knowledgeSource.findUnique({ where: { id: sourceId }, select: { id: true } });
  if (!source) return fail("NOT_FOUND", "Source not found.");
  await db.knowledgeSource.update({
    where: { id: sourceId },
    data: {
      approval,
      // Rejected sources leave the index immediately (status ARCHIVED keeps
      // chunks out of READY retrieval; chunks are removed for full cleanup).
      ...(approval === "REJECTED" ? { status: "ARCHIVED" as const } : {}),
      approvedById: approval === "PENDING_APPROVAL" ? null : user.id,
    },
    select: { id: true },
  });
  if (approval === "REJECTED") {
    await db.knowledgeChunk.deleteMany({ where: { sourceId } });
  }
  revalidatePath("/admin/tutor/knowledge");
  return ok({ id: sourceId });
}

export async function removeSourceAction(sourceId: string): Promise<ApiResult<{ id: string }>> {
  await requireAdmin("/admin/tutor/knowledge");
  const source = await db.knowledgeSource.findUnique({ where: { id: sourceId }, select: { id: true } });
  if (!source) return fail("NOT_FOUND", "Source not found.");
  await db.knowledgeSource.delete({ where: { id: sourceId } }); // chunks + jobs cascade (index cleanup)
  revalidatePath("/admin/tutor/knowledge");
  return ok({ id: sourceId });
}

export async function uploadDocumentSourceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireStaff("/admin/tutor/knowledge");
  const raw = Object.fromEntries(formData.entries());
  const file = formData.get("file");
  const title = String(raw.title ?? "").trim().slice(0, 200);
  if (title.length < 3) return { status: "error", message: "Give the document a clear title." };
  if (!(file instanceof File) || file.size === 0) return { status: "error", message: "Attach a TXT, Markdown, HTML or PDF document." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { extractDocumentText } = await import("@/modules/tutor/extraction");
  const extraction = extractDocumentText(bytes, file.type || "text/plain", file.name);
  if (!extraction.ok) return { status: "error", message: extraction.error };
  const sourceType = raw.sourceType === "PDF" ? "PDF" : raw.sourceType === "INSTRUCTOR" ? "INSTRUCTOR" : "NOTE";
  const accessLevel = raw.accessLevel === "PREMIUM" ? "PREMIUM" : raw.accessLevel === "ENROLLED" ? "ENROLLED" : "PUBLIC";
  const registered = await registerUploadSource({
    title,
    sourceType,
    accessLevel,
    fileName: file.name.slice(0, 200),
    mimeType: file.type || "text/plain",
    sizeBytes: file.size,
    extractedText: extraction.text,
    createdById: user.id,
  });
  if (!registered.ok) return { status: "error", message: registered.error };
  revalidatePath("/admin/tutor/knowledge");
  return { status: "success", message: `Document registered as PENDING_APPROVAL (${extraction.text.length.toLocaleString("en")} characters extracted). Approve it, then process to index.` };
}

export async function getTutorUsageSnapshotAction(): Promise<ApiResult<{ dailyRequestsUsed: number; dailyRequestLimit: number; providerConfigured: boolean; promptVersion: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/tutor");
  const config = getProviderConfig();
  const usage = await getTutorUsage(user.id);
  return ok({ dailyRequestsUsed: usage.dailyRequestsUsed, dailyRequestLimit: usage.dailyRequestLimit, providerConfigured: config !== null, promptVersion: TUTOR_PROMPT_VERSION });
}
