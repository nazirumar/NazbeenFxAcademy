import "server-only";
import { db } from "@/lib/db";
import { renderCommunityMarkdown, markdownToPlainText } from "@/modules/community/markdown";
import { canPostInSpace, canViewSpace, hiddenUserIds, userCanModerate } from "@/modules/community/access";
import { notifyCommunityEvent, filterBlockedRecipients } from "@/modules/community/notifications";
import type { SessionUser } from "@/types/auth";
import type { CommunitySpace, DiscussionThread, DiscussionType, Prisma } from "@prisma/client";

/**
 * Discussion thread service (Phase 10). All writes go through here so
 * rendering, counters, moderation state and access checks stay consistent.
 * Expected failures return typed results; never throw into callers.
 */

export type ServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED"; message: string };

export const MAX_TAGS = 5;
export const THREAD_PAGE_SIZE = 15;

export interface ThreadFilter {
  type?: DiscussionType;
  tag?: string;
  authorId?: string;
  unanswered?: boolean;
  sort?: "latest" | "popular" | "top";
  page?: number;
}

function threadInclude(viewerId: string) {
  return {
    author: { select: { id: true, profile: { select: { username: true, displayName: true, avatarUrl: true, communityVisible: true } } } },
    space: { select: { id: true, slug: true, name: true, kind: true, courseId: true } },
    _count: { select: { posts: true, reactions: true } },
    reactions: { where: { userId: viewerId }, select: { reaction: true } },
    bookmarks: { where: { userId: viewerId }, select: { id: true } },
    follows: { where: { userId: viewerId }, select: { id: true } },
  } satisfies Prisma.DiscussionThreadInclude;
}

export type ThreadListItem = Prisma.DiscussionThreadGetPayload<{ include: ReturnType<typeof threadInclude> }>;

/**
 * Lists VISIBLE threads the viewer is allowed to see, newest/pinned first.
 * Course-scoped threads (courseId/lessonId set) require live course access;
 * blocked authors are excluded; private-profile authors stay listable (their
 * PROFILE page hides activity — threads are community content).
 */
export async function listThreads(
  viewer: SessionUser,
  spaceId: string,
  filter: ThreadFilter = {},
): Promise<{ items: ThreadListItem[]; page: number; pageCount: number; total: number }> {
  const moderator = userCanModerate(viewer);
  const hidden = await hiddenUserIds(viewer.id);

  // Course-scoped threads need per-thread course checks — collect accessible
  // course ids once (cheap: enrollments + published FREE courses).
  const accessibleCourseIds = await accessibleCourseIdsFor(viewer);

  const where: Prisma.DiscussionThreadWhereInput = {
    spaceId,
    status: "VISIBLE",
    OR: [
      { courseId: null },
      { courseId: { in: accessibleCourseIds } },
    ],
    ...(hidden.length > 0 ? { authorId: { notIn: hidden } } : {}),
    ...(filter.type ? { type: filter.type } : {}),
    ...(filter.tag ? { tags: { has: filter.tag } } : {}),
    ...(filter.authorId ? { authorId: filter.authorId } : {}),
    ...(filter.unanswered ? { replyCount: 0, type: "QUESTION" } : {}),
  };

  const total = await db.discussionThread.count({ where });
  const page = Math.max(1, filter.page ?? 1);
  const pageCount = Math.max(1, Math.ceil(total / THREAD_PAGE_SIZE));
  const orderBy: Prisma.DiscussionThreadOrderByWithRelationInput[] =
    filter.sort === "popular"
      ? [{ reactionCount: "desc" }, { replyCount: "desc" }, { lastPostAt: "desc" }]
      : filter.sort === "top"
        ? [{ replyCount: "desc" }, { lastPostAt: "desc" }]
        : [{ pinned: "desc" }, { lastPostAt: "desc" }];

  const items = await db.discussionThread.findMany({
    where,
    include: threadInclude(viewer.id),
    orderBy,
    skip: (page - 1) * THREAD_PAGE_SIZE,
    take: THREAD_PAGE_SIZE,
  });
  // moderator flag unused in list (visibility handled above) — keep for API shape.
  void moderator;
  return { items, page, pageCount, total };
}

/** Course ids whose community discussions the viewer can read. */
export async function accessibleCourseIdsFor(viewer: SessionUser): Promise<string[]> {
  const moderator = userCanModerate(viewer);
  if (moderator) {
    return (await db.course.findMany({ where: { status: { in: ["PUBLISHED", "DRAFT"] } }, select: { id: true } })).map((c) => c.id);
  }
  const enrolled = await db.courseEnrollment.findMany({
    where: { userId: viewer.id, status: { in: ["ACTIVE", "COMPLETED"] } },
    select: { courseId: true },
  });
  const free = await db.course.findMany({ where: { status: "PUBLISHED", access: "FREE" }, select: { id: true } });
  return [...new Set([...enrolled.map((e) => e.courseId), ...free.map((c) => c.id)])];
}

/**
 * Feed: recent VISIBLE threads across every space the viewer can read,
 * pinned Academy Announcements first. Used by /community.
 */
export async function communityFeed(
  viewer: SessionUser,
  filter: ThreadFilter = {},
): Promise<{ items: ThreadListItem[]; page: number; pageCount: number; total: number }> {
  const hidden = await hiddenUserIds(viewer.id);
  const accessibleCourseIds = await accessibleCourseIdsFor(viewer);
  const spaces = await db.communitySpace.findMany({
    where: { status: "ACTIVE" },
    select: { id: true, kind: true, courseId: true },
  });
  const readableSpaceIds = spaces
    .filter((space) => space.kind === "GENERAL" || !space.courseId || accessibleCourseIds.includes(space.courseId))
    .map((space) => space.id);

  const where: Prisma.DiscussionThreadWhereInput = {
    spaceId: { in: readableSpaceIds },
    status: "VISIBLE",
    OR: [{ courseId: null }, { courseId: { in: accessibleCourseIds } }],
    ...(hidden.length > 0 ? { authorId: { notIn: hidden } } : {}),
    ...(filter.type ? { type: filter.type } : {}),
    ...(filter.tag ? { tags: { has: filter.tag } } : {}),
    ...(filter.unanswered ? { replyCount: 0, type: "QUESTION" } : {}),
  };
  const total = await db.discussionThread.count({ where });
  const page = Math.max(1, filter.page ?? 1);
  const pageCount = Math.max(1, Math.ceil(total / THREAD_PAGE_SIZE));
  const orderBy: Prisma.DiscussionThreadOrderByWithRelationInput[] =
    filter.sort === "popular"
      ? [{ reactionCount: "desc" }, { replyCount: "desc" }, { lastPostAt: "desc" }]
      : [{ pinned: "desc" }, { lastPostAt: "desc" }];
  const items = await db.discussionThread.findMany({
    where,
    include: threadInclude(viewer.id),
    orderBy,
    skip: (page - 1) * THREAD_PAGE_SIZE,
    take: THREAD_PAGE_SIZE,
  });
  return { items, page, pageCount, total };
}

export interface CreateThreadInput {
  spaceId: string;
  title: string;
  type: DiscussionType;
  body: string;
  tags?: string[];
  courseId?: string | null;
  lessonId?: string | null;
}

export async function createThread(
  user: SessionUser,
  input: CreateThreadInput,
): Promise<ServiceResult<{ id: string }>> {
  const space = await db.communitySpace.findUnique({ where: { id: input.spaceId } });
  if (!space || space.status !== "ACTIVE") return { ok: false, code: "NOT_FOUND", message: "Space not found." };

  const posting = await canPostInSpace(user, space);
  if (!posting.allowed) {
    return { ok: false, code: "FORBIDDEN", message: postingReason(posting.reason) };
  }

  // Course binding: only staff may post ANNOUNCEMENT; course/lesson scoping
  // requires access and must match the space's course.
  if (space.kind === "COURSE" && space.courseId && input.courseId && input.courseId !== space.courseId) {
    return { ok: false, code: "VALIDATION", message: "Threads in this space belong to its course." };
  }
  if (input.lessonId) {
    const lesson = await db.lesson.findUnique({
      where: { id: input.lessonId },
      select: { id: true, courseId: true, status: true },
    });
    if (!lesson || lesson.status !== "PUBLISHED") {
      return { ok: false, code: "VALIDATION", message: "Lesson not found." };
    }
    if (space.courseId && lesson.courseId !== space.courseId) {
      return { ok: false, code: "VALIDATION", message: "That lesson is not part of this space's course." };
    }
    input.courseId = lesson.courseId;
  }

  const bodyHtml = renderCommunityMarkdown(input.body);
  const bodyPlain = markdownToPlainText(input.body);
  const now = new Date();

  const thread = await db.discussionThread.create({
    data: {
      spaceId: space.id,
      authorId: user.id,
      title: input.title.trim(),
      type: input.type,
      bodyMd: input.body.trim(),
      bodyHtml,
      bodyPlain,
      tags: input.tags ?? [],
      courseId: input.courseId ?? (space.kind === "COURSE" ? space.courseId : null),
      lessonId: input.lessonId ?? null,
      lastPostAt: now,
      follows: { create: { userId: user.id } }, // authors auto-follow their thread
    },
    select: { id: true },
  });

  // Followed-space activity: notify space followers (blocks + prefs applied,
  // capped to keep writes bounded).
  const followers = await db.spaceFollow.findMany({
    where: { spaceId: space.id, userId: { not: user.id } },
    select: { userId: true },
    take: 200,
  });
  const recipients = await filterBlockedRecipients(
    user.id,
    followers.map((f) => f.userId),
  );
  await notifyCommunityEvent({
    type: "COMMUNITY_SPACE_ACTIVITY",
    recipientIds: recipients,
    excludeIds: [user.id],
    title: `New discussion in ${space.name}`,
    message: input.title.trim(),
    actionUrl: `/community/discussions/${thread.id}`,
  });

  return { ok: true, data: { id: thread.id } };
}

function postingReason(reason: string | undefined): string {
  switch (reason) {
    case "SUSPENDED": return "Your community posting privileges are suspended.";
    case "BANNED": return "Your community access is banned.";
    case "STAFF_ONLY": return "Only instructors and moderators can post in this space.";
    case "COURSE_REQUIRED": return "Enroll in the course to join its discussions.";
    case "SPACE_ARCHIVED": return "This space is archived.";
    default: return "You cannot post in this space.";
  }
}

export async function getThreadForViewer(
  user: SessionUser,
  threadId: string,
): Promise<
  ServiceResult<{
    thread: DiscussionThread & {
      space: CommunitySpace;
      author: { id: string; name: string | null; profile: { username: string | null; displayName: string | null; avatarUrl: string | null } | null };
    };
    isModerator: boolean;
    isAuthor: boolean;
  }>
> {
  const thread = await db.discussionThread.findUnique({
    where: { id: threadId },
    include: {
      space: true,
      author: { select: { id: true, name: true, profile: { select: { username: true, displayName: true, avatarUrl: true } } } },
    },
  });
  if (!thread) return { ok: false, code: "NOT_FOUND", message: "Discussion not found." };

  const moderator = userCanModerate(user);
  const isAuthor = thread.authorId === user.id;
  // REMOVED content: visible to moderators and the author only.
  if (thread.status === "REMOVED" && !moderator && !isAuthor) {
    return { ok: false, code: "NOT_FOUND", message: "Discussion not found." };
  }

  const space = thread.space;
  if (space.status !== "ACTIVE" && !moderator) {
    return { ok: false, code: "NOT_FOUND", message: "Discussion not found." };
  }
  const view = await canViewSpace(user, space);
  if (!view.allowed && !moderator) {
    return { ok: false, code: "FORBIDDEN", message: viewReason(view.reason) };
  }
  if (thread.courseId && !moderator && !isAuthor) {
    const accessible = await accessibleCourseIdsFor(user);
    if (!accessible.includes(thread.courseId)) {
      return { ok: false, code: "FORBIDDEN", message: "You do not have access to this course discussion." };
    }
  }
  return { ok: true, data: { thread, isModerator: moderator, isAuthor } };
}

function viewReason(reason: string | undefined): string {
  if (reason === "COURSE_REQUIRED") return "Enroll in the course to view this discussion.";
  return "You do not have access to this discussion.";
}

export async function editThread(
  user: SessionUser,
  threadId: string,
  input: { title?: string; body?: string; tags?: string[]; type?: DiscussionType },
): Promise<ServiceResult<{ id: string }>> {
  const thread = await db.discussionThread.findUnique({ where: { id: threadId }, select: { id: true, authorId: true, locked: true } });
  if (!thread) return { ok: false, code: "NOT_FOUND", message: "Discussion not found." };
  const moderator = userCanModerate(user);
  if (thread.authorId !== user.id && !moderator) {
    return { ok: false, code: "FORBIDDEN", message: "You can only edit your own discussions." };
  }
  const data: Prisma.DiscussionThreadUpdateInput = {};
  if (input.title !== undefined) data.title = input.title.trim();
  if (input.body !== undefined) {
    data.bodyMd = input.body.trim();
    data.bodyHtml = renderCommunityMarkdown(input.body);
    data.bodyPlain = markdownToPlainText(input.body);
  }
  if (input.tags !== undefined) data.tags = input.tags;
  if (input.type !== undefined && moderator) data.type = input.type;
  await db.discussionThread.update({ where: { id: threadId }, data });
  return { ok: true, data: { id: threadId } };
}

/** Author soft-delete (unrecoverable by them) or moderator remove/restore. */
export async function setThreadStatus(
  user: SessionUser,
  threadId: string,
  removed: boolean,
): Promise<ServiceResult<{ id: string }>> {
  const thread = await db.discussionThread.findUnique({ where: { id: threadId }, select: { id: true, authorId: true, status: true } });
  if (!thread) return { ok: false, code: "NOT_FOUND", message: "Discussion not found." };
  const moderator = userCanModerate(user);
  if (!moderator && thread.authorId !== user.id) {
    return { ok: false, code: "FORBIDDEN", message: "You can only delete your own discussions." };
  }
  if (!moderator && thread.status === "REMOVED") {
    return { ok: false, code: "NOT_FOUND", message: "Discussion not found." };
  }
  await db.discussionThread.update({
    where: { id: threadId },
    data: {
      status: removed ? "REMOVED" : "VISIBLE",
      removedAt: removed ? new Date() : null,
      removedById: removed ? user.id : null,
    },
    select: { id: true },
  });
  return { ok: true, data: { id: threadId } };
}

export async function setThreadPinned(user: SessionUser, threadId: string, pinned: boolean): Promise<ServiceResult<{ id: string }>> {
  if (!userCanModerate(user)) return { ok: false, code: "FORBIDDEN", message: "Moderator access required." };
  await db.discussionThread.update({ where: { id: threadId }, data: { pinned }, select: { id: true } });
  return { ok: true, data: { id: threadId } };
}

export async function setThreadLocked(user: SessionUser, threadId: string, locked: boolean): Promise<ServiceResult<{ id: string }>> {
  if (!userCanModerate(user)) return { ok: false, code: "FORBIDDEN", message: "Moderator access required." };
  await db.discussionThread.update({ where: { id: threadId }, data: { locked }, select: { id: true } });
  return { ok: true, data: { id: threadId } };
}
