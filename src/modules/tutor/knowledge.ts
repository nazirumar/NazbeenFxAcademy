import "server-only";
import { db } from "@/lib/db";
import { isAdmin } from "@/lib/authorization";
import { resolveCourseAccess, resolveLessonAccess } from "@/modules/courses/access";
import type { SessionUser } from "@/types/auth";

/**
 * Knowledge retrieval (Phase 09 RAG) — the security core.
 *
 * Access filtering happens in three layers, and ALL must pass before a chunk
 * can leave the database:
 *   1. Candidate sources: only APPROVED + READY sources; per-source access
 *      clause (PUBLIC library sources for everyone; course-tied sources only
 *      for courses the user's resolveCourseAccess grants AND that are
 *      published).
 *   2. Per-chunk re-verification (defense in depth): every retrieved chunk's
 *      lesson/course access is re-checked with the authoritative Phase 04
 *      resolvers (resolveLessonAccess / resolveCourseAccess). Guessing a
 *      source/course/lesson id can never bypass this.
 *   3. Context hygiene: relevance threshold + hard cap on retrieved
 *      characters per request.
 *
 * Technology: PostgreSQL native full-text search (to_tsvector expression GIN
 * index + websearch_to_tsquery + ts_rank) with a trigram (pg_trgm)
 * similarity boost for fuzzy queries. pgvector is NOT available on this
 * deployment — this is the documented substitution per the Phase 09 spec.
 * Retrieval is LLM-provider-independent; without any AI provider the topic
 * library, published lessons and quizzes remain accessible.
 */

export interface RetrievedChunk {
  chunkId: string;
  sourceId: string;
  sourceTitle: string;
  sourceType: string;
  accessLevel: string;
  courseId: string | null;
  lessonId: string | null;
  sectionTitle: string | null;
  content: string;
  score: number;
  courseTitle: string | null;
  lessonTitle: string | null;
  lessonSlug: string | null;
}

export interface RetrievalOptions {
  /** Restrict to a course (course-aware tutor). Access is still verified. */
  courseId?: string;
  /** Restrict to a lesson (lesson-aware tutor). Access is still verified. */
  lessonId?: string;
  /** Only course/lesson material (skips the general library sources). */
  courseScopeOnly?: boolean;
  topK?: number;
  minScore?: number;
}

const DEFAULT_TOP_K = 6;
const DEFAULT_MIN_SCORE = 0.01;
/** Hard cap on total retrieved characters per request. */
const MAX_RETRIEVED_CHARS = 8000;

/**
 * Retrieves the most relevant AUTHORIZED chunks for a query. Returns [] when
 * nothing clears the relevance threshold — callers must treat that as "no
 * grounded answer possible" and say so, never let the model improvise.
 */
export async function retrieveKnowledge(
  user: SessionUser,
  query: string,
  options: RetrievalOptions = {},
): Promise<RetrievedChunk[]> {
  const cleaned = query.trim().slice(0, 500);
  if (cleaned.length < 2) return [];
  const admin = isAdmin(user);
  const topK = Math.min(options.topK ?? DEFAULT_TOP_K, 12);
  const minScore = options.minScore ?? DEFAULT_MIN_SCORE;

  // Layer 1 — candidate sources with the access clause baked into the query.
  const publishedCourseIds = (
    await db.course.findMany({ where: { status: "PUBLISHED" }, select: { id: true } })
  ).map((course) => course.id);
  // Candidate courses: published courses that are either FREE (open access,
  // same as the player) or the user is enrolled in. Entitlement details are
  // re-checked authoritatively per chunk below.
  const freePublishedCourseIds = (
    await db.course.findMany({ where: { status: "PUBLISHED", access: "FREE" }, select: { id: true } })
  ).map((course) => course.id);
  const enrolledPublishedCourseIds = admin
    ? []
    : (
        await db.courseEnrollment.findMany({
          where: { userId: user.id, status: { in: ["ACTIVE", "COMPLETED"] }, courseId: { in: publishedCourseIds } },
          select: { courseId: true },
        })
      ).map((enrollment) => enrollment.courseId);
  const accessibleCourseIds = admin
    ? publishedCourseIds
    : [...new Set([...freePublishedCourseIds, ...enrolledPublishedCourseIds])];

  const candidateSources = await db.knowledgeSource.findMany({
    where: {
      approval: "APPROVED",
      status: "READY",
      ...(options.courseId ? { courseId: options.courseId } : {}),
      ...(options.lessonId ? { lessonId: options.lessonId } : {}),
      ...(options.courseScopeOnly ? { sourceType: { in: ["LESSON", "INSTRUCTOR"] as ("LESSON" | "INSTRUCTOR")[] } } : {}),
      ...(admin
        ? {}
        : {
            OR: [
              // General library: public article/note/external sources.
              { accessLevel: "PUBLIC", sourceType: { in: ["ARTICLE", "NOTE", "EXTERNAL"] as ("ARTICLE" | "NOTE" | "EXTERNAL")[] }, lessonId: null },
              // Course-tied sources: published courses the user can access
              // (resolveCourseAccess is re-checked authoritatively per chunk).
              { courseId: { in: accessibleCourseIds } },
            ],
          }),
    },
    select: { id: true },
    take: 2000,
  });
  if (candidateSources.length === 0) return [];
  const sourceIds = candidateSources.map((source) => source.id);

  // Layer 2 — relevance scoring (FTS + trigram boost) over the candidate set.
  const scored = await db.$queryRaw<{ chunkId: string; score: number }[]>`
    SELECT c.id AS "chunkId",
           ts_rank(to_tsvector('english', c.content), websearch_to_tsquery('english', ${cleaned}))
           + 0.3 * similarity(c.content, ${cleaned}) AS score
    FROM knowledge_chunks c
    WHERE c."sourceId" = ANY(${sourceIds})
      AND (to_tsvector('english', c.content) @@ websearch_to_tsquery('english', ${cleaned})
           OR similarity(c.content, ${cleaned}) > 0.15)
    ORDER BY score DESC
    LIMIT ${topK}
  `;
  const usable = scored.filter((row) => row.score >= minScore);
  if (usable.length === 0) return [];

  const chunks = await db.knowledgeChunk.findMany({
    where: { id: { in: usable.map((row) => row.chunkId) } },
    include: {
      source: {
        select: {
          id: true, title: true, sourceType: true, accessLevel: true, approval: true, status: true,
          courseId: true, lessonId: true,
          course: { select: { title: true, status: true } },
          lesson: { select: { title: true, slug: true, status: true } },
        },
      },
    },
  });
  const scoreById = new Map(usable.map((row) => [row.chunkId, row.score]));

  // Layer 3 — authoritative per-chunk re-verification + context cap.
  const lessonAccessCache = new Map<string, boolean>();
  const courseAccessCache = new Map<string, boolean>();
  const verified: RetrievedChunk[] = [];
  let usedChars = 0;
  for (const chunk of chunks.sort((a, b) => (scoreById.get(b.id) ?? 0) - (scoreById.get(a.id) ?? 0))) {
    const source = chunk.source;
    // Re-verify the source itself is still approved + ready.
    if (source.approval !== "APPROVED" || source.status !== "READY") continue;
    // Published-course rule for everyone (students AND admins in chat).
    if (source.courseId && source.course?.status !== "PUBLISHED") continue;
    if (source.lessonId && source.lesson?.status !== "PUBLISHED") continue;

    if (source.courseId) {
      let courseOk = courseAccessCache.get(source.courseId);
      if (courseOk === undefined) {
        courseOk = admin ? true : (await resolveCourseAccess(user, source.courseId)).allowed;
        courseAccessCache.set(source.courseId, courseOk);
      }
      if (!courseOk) continue;
    }
    if (source.lessonId) {
      let lessonOk = lessonAccessCache.get(source.lessonId);
      if (lessonOk === undefined) {
        lessonOk = admin ? true : (await resolveLessonAccess(user, source.lessonId)).allowed;
        lessonAccessCache.set(source.lessonId, lessonOk);
      }
      if (!lessonOk) continue;
    }

    if (usedChars + chunk.content.length > MAX_RETRIEVED_CHARS) continue;
    usedChars += chunk.content.length;
    verified.push({
      chunkId: chunk.id,
      sourceId: source.id,
      sourceTitle: source.title,
      sourceType: source.sourceType,
      accessLevel: source.accessLevel,
      courseId: source.courseId,
      lessonId: source.lessonId,
      sectionTitle: chunk.sectionTitle,
      content: chunk.content,
      score: scoreById.get(chunk.id) ?? 0,
      courseTitle: source.course?.title ?? null,
      lessonTitle: source.lesson?.title ?? null,
      lessonSlug: source.lesson?.slug ?? null,
    });
    if (verified.length >= topK) break;
  }
  return verified;
}

/** Verifies a user may read a specific lesson (for lesson-scoped tutor UI). */
export async function userCanAccessLesson(user: SessionUser, lessonId: string): Promise<boolean> {
  const access = await resolveLessonAccess(user, lessonId);
  return access.allowed;
}

/** Verifies a user may read a specific course (for course-scoped tutor UI). */
export async function userCanAccessCourse(user: SessionUser, courseId: string): Promise<boolean> {
  const access = await resolveCourseAccess(user, courseId);
  return access.allowed;
}
