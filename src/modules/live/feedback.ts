import "server-only";
import { db } from "@/lib/db";
import { canManageSession } from "@/modules/live/access";
import type { SessionUser } from "@/types/auth";

/**
 * Session feedback (Phase 11) — optional, one submission per participant per
 * session, accepted from the join window until 14 days after the end.
 * Ratings are 1-5; visibility: own submission, instructor summary, admin.
 * No public rating statistics exist unless admins authorize publication later.
 */

export type FeedbackResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "NOT_FOUND" | "FORBIDDEN" | "CONFLICT" | "VALIDATION"; message: string };

const FEEDBACK_WINDOW_DAYS = 14;

function clampRating(value: number): number | null {
  return Number.isInteger(value) && value >= 1 && value <= 5 ? value : null;
}

export async function submitFeedback(
  user: SessionUser,
  input: { sessionId: string; overall: number; clarity?: number | null; instructorRating?: number | null; suggestion?: string | null },
): Promise<FeedbackResult<{ id: string }>> {
  const session = await db.liveSession.findUnique({
    where: { id: input.sessionId },
    select: { id: true, slug: true, status: true, startsAt: true, endsAt: true, joinWindowMinutes: true },
  });
  if (!session) return { ok: false, code: "NOT_FOUND", message: "Session not found." };
  const endGrace = session.endsAt.getTime() + FEEDBACK_WINDOW_DAYS * 24 * 60 * 60_000;
  if (session.endsAt.getTime() > Date.now() && Date.now() < session.startsAt.getTime() - session.joinWindowMinutes * 60_000) {
    return { ok: false, code: "CONFLICT", message: "Feedback opens when the session starts." };
  }
  if (endGrace < Date.now()) return { ok: false, code: "CONFLICT", message: "The feedback window for this session has closed." };
  const registration = await db.liveSessionRegistration.findUnique({
    where: { sessionId_userId: { sessionId: session.id, userId: user.id } },
    select: { id: true, status: true },
  });
  if (!registration || registration.status === "CANCELLED") {
    return { ok: false, code: "FORBIDDEN", message: "Only registered participants can submit feedback." };
  }
  const overall = clampRating(input.overall);
  if (overall === null) return { ok: false, code: "VALIDATION", message: "Overall feedback must be a 1-5 rating." };
  const clarity = input.clarity === null || input.clarity === undefined ? null : clampRating(input.clarity);
  const instructorRating = input.instructorRating === null || input.instructorRating === undefined ? null : clampRating(input.instructorRating);
  const suggestion = input.suggestion?.trim().slice(0, 1000) || null;

  const existing = await db.liveSessionFeedback.findUnique({
    where: { sessionId_userId: { sessionId: session.id, userId: user.id } },
    select: { id: true, createdAt: true },
  });
  if (existing) {
    await db.liveSessionFeedback.update({
      where: { id: existing.id },
      data: { overall: overall!, clarity, instructorRating, suggestion },
      select: { id: true },
    });
    return { ok: true, data: { id: existing.id } };
  }
  const row = await db.liveSessionFeedback.create({
    data: { sessionId: session.id, userId: user.id, overall: overall!, clarity, instructorRating, suggestion },
    select: { id: true },
  });
  return { ok: true, data: { id: row.id } };
}

export async function getMyFeedback(userId: string, sessionId: string) {
  return db.liveSessionFeedback.findUnique({
    where: { sessionId_userId: { sessionId, userId } },
    select: { id: true, overall: true, clarity: true, instructorRating: true, suggestion: true, createdAt: true },
  });
}

/** Instructor/admin summary — honest aggregates over real submissions only. */
export async function feedbackSummary(
  actor: SessionUser,
  sessionId: string,
): Promise<FeedbackResult<{
  count: number;
  averageOverall: number | null;
  averageClarity: number | null;
  averageInstructor: number | null;
  suggestions: { suggestion: string; createdAt: Date }[];
}>> {
  const session = await db.liveSession.findUnique({ where: { id: sessionId }, select: { id: true, createdById: true } });
  if (!session) return { ok: false, code: "NOT_FOUND", message: "Session not found." };
  if (!(await canManageSession(actor, session))) return { ok: false, code: "FORBIDDEN", message: "Not your session." };
  const rows = await db.liveSessionFeedback.findMany({
    where: { sessionId },
    select: { overall: true, clarity: true, instructorRating: true, suggestion: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const avg = (values: number[]) => (values.length === 0 ? null : Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(2)));
  return {
    ok: true,
    data: {
      count: rows.length,
      averageOverall: avg(rows.map((row) => row.overall)),
      averageClarity: avg(rows.map((row) => row.clarity).filter((value): value is number => value !== null)),
      averageInstructor: avg(rows.map((row) => row.instructorRating).filter((value): value is number => value !== null)),
      suggestions: rows.filter((row) => row.suggestion).map((row) => ({ suggestion: row.suggestion!, createdAt: row.createdAt })),
    },
  };
}
