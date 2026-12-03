import "server-only";
import { db } from "@/lib/db";
import { canManageSession, canViewSession, type AccessSession } from "@/modules/live/access";
import { createThread } from "@/modules/community/threads";
import type { SessionUser } from "@/types/auth";

/**
 * Live ↔ community integration (Phase 11) — reuses the Phase 10 platform.
 * A session may link ONE discussion thread (Q&A, announcements, follow-ups).
 * Staff create the thread inside a chosen space; the link is then visible on
 * the session page and respects ALL community rules (space access, course
 * gating, moderation) — nothing here bypasses them.
 */

export type LiveCommunityResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "NOT_FOUND" | "FORBIDDEN" | "VALIDATION" | "CONFLICT"; message: string };

export async function createSessionDiscussion(
  actor: SessionUser,
  input: { sessionId: string; spaceId: string; title?: string; body?: string },
): Promise<LiveCommunityResult<{ threadId: string }>> {
  const session = await db.liveSession.findUnique({
    where: { id: input.sessionId },
    select: { id: true, slug: true, title: true, type: true, startsAt: true, timezone: true, communityThreadId: true, createdById: true, courseId: true, status: true, visibility: true, endsAt: true, joinWindowMinutes: true },
  });
  if (!session) return { ok: false, code: "NOT_FOUND", message: "Session not found." };
  if (!(await canManageSession(actor, session))) {
    return { ok: false, code: "FORBIDDEN", message: "You can only manage sessions you are assigned to." };
  }
  if (session.communityThreadId) {
    return { ok: false, code: "CONFLICT", message: "This session already has a linked discussion." };
  }
  const space = await db.communitySpace.findUnique({ where: { id: input.spaceId }, select: { id: true, slug: true } });
  if (!space) return { ok: false, code: "VALIDATION", message: "Space not found." };

  const when = new Intl.DateTimeFormat("en", { timeZone: session.timezone, dateStyle: "full", timeStyle: "short" }).format(session.startsAt);
  const title = (input.title?.trim() || `Live session Q&A: ${session.title}`).slice(0, 140);
  const body = (input.body?.trim() || [
    `Discussion for the live session **${session.title}** (${when}).`,
    "",
    "Ask questions before the session and continue the discussion after it. Educational discussion only — no signals, no profit claims.",
  ].join("\n")).slice(0, 8000);

  // The community service enforces posting rights, sanitizes and audits.
  const created = await createThread(actor, {
    spaceId: space.id,
    title,
    type: "QUESTION",
    body,
    tags: ["live-session"],
  });
  if (!created.ok) {
    return { ok: false, code: created.code === "VALIDATION" ? "VALIDATION" : "CONFLICT", message: created.message };
  }
  await db.liveSession.update({ where: { id: session.id }, data: { communityThreadId: created.data.id, communitySpaceId: space.id } });
  return { ok: true, data: { threadId: created.data.id } };
}

/** The viewer's view of the linked discussion (respects community access). */
export async function getSessionDiscussionLink(
  viewer: SessionUser,
  sessionId: string,
): Promise<{ title: string; url: string; accessible: boolean } | null> {
  const session = await db.liveSession.findUnique({
    where: { id: sessionId },
    select: { communityThreadId: true },
  });
  if (!session?.communityThreadId) return null;
  const thread = await db.discussionThread.findUnique({
    where: { id: session.communityThreadId },
    select: { id: true, title: true, status: true, spaceId: true, courseId: true, authorId: true },
  });
  if (!thread || thread.status !== "VISIBLE") return null;
  // Community access is enforced by the thread page itself; here we only
  // decide whether to render the link (never leaking restricted titles).
  const { canViewThreadSpace } = await probeAccess();
  const accessible = await canViewThreadSpace(viewer, thread);
  return { title: thread.title, url: `/community/discussions/${thread.id}`, accessible };
}

async function probeAccess() {
  // Local helper wrapping space visibility for the linked thread.
  return {
    canViewThreadSpace: async (
      viewer: SessionUser,
      thread: { spaceId: string; courseId: string | null; authorId: string },
    ): Promise<boolean> => {
      const space = await db.communitySpace.findUnique({
        where: { id: thread.spaceId },
        select: { id: true, kind: true, status: true, courseId: true },
      });
      if (!space || space.status !== "ACTIVE") return false;
      if (space.kind === "COURSE" && space.courseId && !["INSTRUCTOR", "MODERATOR", "ADMIN", "SUPER_ADMIN"].includes(viewer.role)) {
        const { resolveCourseAccess } = await import("@/modules/courses/access");
        if (!(await resolveCourseAccess(viewer, space.courseId)).allowed) return false;
      }
      if (thread.courseId && !["INSTRUCTOR", "MODERATOR", "ADMIN", "SUPER_ADMIN"].includes(viewer.role)) {
        const { resolveCourseAccess } = await import("@/modules/courses/access");
        if (!(await resolveCourseAccess(viewer, thread.courseId)).allowed) return false;
      }
      return true;
    },
  };
}

// Re-exported for pages that need the full access check on the session itself.
export { canViewSession as checkSessionView, type AccessSession };
