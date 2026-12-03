import "server-only";
import { db } from "@/lib/db";
import { fail, ok, type ApiResult } from "@/types/api";
import { TOPIC_SEEDS } from "@/config/tutor-topics";

/**
 * Tutor data access (Phase 09) — every query is ownership-scoped. Foreign
 * records are 404-shaped. Topics seed idempotently on first read.
 */

// ---------------------------------------------------------------------------
// Topic library
// ---------------------------------------------------------------------------

let topicsSeeded = false;

/** Idempotent seed of the curated Forex topic library. */
export async function ensureTopicsSeeded(): Promise<void> {
  if (topicsSeeded) return;
  const count = await db.tutorTopic.count();
  if (count < TOPIC_SEEDS.length) {
    for (const seed of TOPIC_SEEDS) {
      await db.tutorTopic.upsert({
        where: { slug: seed.slug },
        create: {
          slug: seed.slug,
          title: seed.title,
          category: seed.category,
          description: seed.description,
          difficulty: seed.difficulty,
          objectives: seed.objectives,
          relatedTopicSlugs: seed.relatedTopicSlugs,
          lessonLinks: [],
        },
        update: {},
      });
    }
  }
  topicsSeeded = true;
}

export async function listTopics() {
  await ensureTopicsSeeded();
  return db.tutorTopic.findMany({ orderBy: [{ category: "asc" }, { difficulty: "asc" }, { title: "asc" }] });
}

export async function getTopic(slug: string) {
  await ensureTopicsSeeded();
  return db.tutorTopic.findUnique({ where: { slug } });
}

// ---------------------------------------------------------------------------
// Conversations
// ---------------------------------------------------------------------------

export async function listTutorConversations(userId: string) {
  return db.tutorConversation.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    include: { messages: { orderBy: { createdAt: "asc" }, take: 1, select: { content: true } } },
  });
}

export async function getOwnedTutorConversation(userId: string, conversationId: string) {
  return db.tutorConversation.findFirst({ where: { id: conversationId, userId } });
}

export async function getTutorMessages(conversationId: string) {
  return db.tutorMessage.findMany({
    where: { conversationId },
    orderBy: { createdAt: "asc" },
    include: { feedback: { select: { rating: true } } },
  });
}

export async function renameTutorConversation(userId: string, conversationId: string, title: string): Promise<ApiResult<{ id: string }>> {
  const owned = await getOwnedTutorConversation(userId, conversationId);
  if (!owned) return fail("NOT_FOUND", "Conversation not found.");
  await db.tutorConversation.update({ where: { id: conversationId }, data: { title: title.slice(0, 80) }, select: { id: true } });
  return ok({ id: conversationId });
}

export async function deleteTutorConversation(userId: string, conversationId: string): Promise<ApiResult<{ id: string }>> {
  const owned = await getOwnedTutorConversation(userId, conversationId);
  if (!owned) return fail("NOT_FOUND", "Conversation not found.");
  await db.tutorConversation.delete({ where: { id: conversationId } });
  return ok({ id: conversationId });
}

export async function clearTutorConversations(userId: string): Promise<ApiResult<{ count: number }>> {
  const result = await db.tutorConversation.deleteMany({ where: { userId } });
  return ok({ count: result.count });
}

export async function setTutorMessageFeedback(userId: string, messageId: string, rating: "UP" | "DOWN"): Promise<ApiResult<{ id: string }>> {
  const message = await db.tutorMessage.findFirst({ where: { id: messageId, userId: userId }, select: { id: true } });
  if (!message) return fail("NOT_FOUND", "Message not found.");
  const feedback = await db.tutorFeedback.upsert({
    where: { userId_messageId: { userId, messageId } },
    create: { messageId, userId, rating },
    update: { rating },
    select: { id: true },
  });
  return ok(feedback);
}

// ---------------------------------------------------------------------------
// Preferences
// ---------------------------------------------------------------------------

export async function getTutorPreferences(userId: string) {
  const preference = await db.tutorPreference.findUnique({ where: { userId } });
  return preference ?? { userId, level: "BEGINNER" as const, answerStyle: "CONCISE" as const, language: "EN" as const, updatedAt: null };
}

export async function saveTutorPreferences(userId: string, input: { level: "BEGINNER" | "INTERMEDIATE" | "ADVANCED"; answerStyle: "CONCISE" | "DETAILED"; language: "EN" | "HA" }): Promise<ApiResult<{ userId: string }>> {
  await db.tutorPreference.upsert({
    where: { userId },
    create: { userId, level: input.level, answerStyle: input.answerStyle, language: input.language },
    update: { level: input.level, answerStyle: input.answerStyle, language: input.language },
    select: { userId: true },
  });
  return ok({ userId });
}

// ---------------------------------------------------------------------------
// Practice quizzes
// ---------------------------------------------------------------------------

export async function listPracticeQuizzes(userId: string) {
  return db.tutorPracticeQuiz.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 30,
    include: { questions: { select: { id: true, prompt: true, ordinal: true } }, attempts: { orderBy: { createdAt: "desc" }, take: 1, select: { scorePercent: true, createdAt: true } } },
  });
}

export async function getOwnedPracticeQuiz(userId: string, quizId: string) {
  return db.tutorPracticeQuiz.findFirst({
    where: { id: quizId, userId },
    include: { questions: { orderBy: { ordinal: "asc" } } },
  });
}

export async function listPracticeAttempts(userId: string, quizId?: string) {
  return db.tutorPracticeAttempt.findMany({
    where: { userId, ...(quizId ? { quizId } : {}) },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
}

export async function deletePracticeQuiz(userId: string, quizId: string): Promise<ApiResult<{ id: string }>> {
  const owned = await getOwnedPracticeQuiz(userId, quizId);
  if (!owned) return fail("NOT_FOUND", "Practice quiz not found.");
  await db.tutorPracticeQuiz.delete({ where: { id: quizId } });
  return ok({ id: quizId });
}

// ---------------------------------------------------------------------------
// Flashcards
// ---------------------------------------------------------------------------

export async function listFlashcards(userId: string) {
  return db.tutorFlashcard.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    take: 200,
    include: { progress: { where: { userId }, select: { box: true, dueAt: true, status: true, reviewCount: true, correctCount: true, lastReviewedAt: true } } },
  });
}

export async function getOwnedFlashcard(userId: string, cardId: string) {
  return db.tutorFlashcard.findFirst({ where: { id: cardId, userId } });
}

export async function deleteFlashcard(userId: string, cardId: string): Promise<ApiResult<{ id: string }>> {
  const owned = await getOwnedFlashcard(userId, cardId);
  if (!owned) return fail("NOT_FOUND", "Flashcard not found.");
  await db.tutorFlashcard.delete({ where: { id: cardId } }); // progress cascades
  return ok({ id: cardId });
}

// ---------------------------------------------------------------------------
// Recommendations
// ---------------------------------------------------------------------------

export async function listRecommendations(userId: string) {
  return db.tutorRecommendation.findMany({
    where: { userId, status: { in: ["OPEN", "ACCEPTED"] } },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
}

export async function setRecommendationStatus(userId: string, recommendationId: string, status: "OPEN" | "ACCEPTED" | "DISMISSED" | "DONE"): Promise<ApiResult<{ id: string }>> {
  const owned = await db.tutorRecommendation.findFirst({ where: { id: recommendationId, userId }, select: { id: true } });
  if (!owned) return fail("NOT_FOUND", "Recommendation not found.");
  await db.tutorRecommendation.update({ where: { id: recommendationId }, data: { status }, select: { id: true } });
  return ok({ id: recommendationId });
}

// ---------------------------------------------------------------------------
// Usage (reuses Phase 08 AIUsageRecord with kind="tutor-*")
// ---------------------------------------------------------------------------

export async function recordTutorUsage(
  userId: string,
  usage: { provider: string; model: string; inputTokens: number | null; outputTokens: number | null; status: "SUCCESS" | "FAILED" | "RATE_LIMITED"; kind: string },
): Promise<void> {
  await db.aIUsageRecord.create({
    data: {
      userId,
      provider: usage.provider,
      model: usage.model,
      inputTokens: usage.inputTokens ?? 0,
      outputTokens: usage.outputTokens ?? 0,
      status: usage.status,
      kind: usage.kind,
    },
    select: { id: true },
  });
}
