import "server-only";
import { db } from "@/lib/db";
import { renderCommunityMarkdown, markdownToPlainText } from "@/modules/community/markdown";
import { areBlocked, hiddenUserIds, userCanModerate } from "@/modules/community/access";
import { nextReplyDepth, MAX_REPLY_DEPTH, parseMentions } from "@/modules/community/text";
import { notifyCommunityUser } from "@/modules/community/notifications";
import type { SessionUser } from "@/types/auth";
import type { Prisma } from "@prisma/client";

/**
 * Discussion post (reply) service (Phase 10).
 *
 * Nesting is capped at MAX_REPLY_DEPTH — a reply deeper than the cap is
 * rejected with a clear message (never silently re-parented). Every write
 * updates thread counters transactionally. Mentions resolve usernames to
 * users at write time; blocked pairs produce no mention rows and no
 * notifications. Authors auto-follow threads they participate in.
 */

export type ServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT"; message: string };

const postInclude = {
  author: { select: { id: true, profile: { select: { username: true, displayName: true, avatarUrl: true, communityVisible: true } } } },
} satisfies Prisma.DiscussionPostInclude;

export type PostWithAuthor = Prisma.DiscussionPostGetPayload<{ include: typeof postInclude }>;

/**
 * Loads ALL visible posts of a thread (flat, ordered) — the UI assembles the
 * tree client-side of the query with a hard depth cap, so rendering can never
 * recurse unboundedly.
 */
export async function listPosts(
  viewer: SessionUser,
  threadId: string,
): Promise<PostWithAuthor[]> {
  const hidden = await hiddenUserIds(viewer.id);
  return db.discussionPost.findMany({
    where: {
      threadId,
      status: "VISIBLE",
      ...(hidden.length > 0 ? { authorId: { notIn: hidden } } : {}),
    },
    include: postInclude,
    orderBy: { createdAt: "asc" },
  });
}

export interface CreatePostInput {
  threadId: string;
  body: string;
  parentPostId?: string | null;
}

export async function createPost(
  user: SessionUser,
  input: CreatePostInput,
): Promise<ServiceResult<{ id: string }>> {
  const thread = await db.discussionThread.findUnique({
    where: { id: input.threadId },
    include: { space: { select: { id: true, kind: true, courseId: true, status: true, name: true } } },
  });
  if (!thread || thread.status === "REMOVED") return { ok: false, code: "NOT_FOUND", message: "Discussion not found." };
  if (thread.locked) return { ok: false, code: "CONFLICT", message: "This discussion is locked." };

  // A blocked pair can never interact — including replying to each other's
  // threads at the top level (the thread author check) and nested (parent).
  if (await areBlocked(user.id, thread.authorId)) {
    return { ok: false, code: "FORBIDDEN", message: "You cannot reply to this member." };
  }

  // Course-scoped threads: reply access == course access.
  if (thread.courseId) {
    const { accessibleCourseIdsFor } = await import("@/modules/community/threads");
    const accessible = await accessibleCourseIdsFor(user);
    if (!accessible.includes(thread.courseId)) {
      return { ok: false, code: "FORBIDDEN", message: "You do not have access to this course discussion." };
    }
  }

  let depth = 0;
  if (input.parentPostId) {
    const parent = await db.discussionPost.findUnique({
      where: { id: input.parentPostId },
      select: { id: true, threadId: true, status: true, depth: true, authorId: true },
    });
    if (!parent || parent.threadId !== input.threadId || parent.status !== "VISIBLE") {
      return { ok: false, code: "NOT_FOUND", message: "The reply target no longer exists." };
    }
    const depthResult = nextReplyDepth(parent.depth);
    if (depthResult === null) {
      return { ok: false, code: "CONFLICT", message: `Replies are limited to ${MAX_REPLY_DEPTH} levels of nesting — reply closer to the top of this branch.` };
    }
    depth = depthResult;
    // A blocked pair can never interact: reject replies across the block.
    if (await areBlocked(user.id, parent.authorId)) {
      return { ok: false, code: "FORBIDDEN", message: "You cannot reply to this member." };
    }
  }

  const bodyHtml = renderCommunityMarkdown(input.body);
  const bodyPlain = markdownToPlainText(input.body);
  const now = new Date();

  const result = await db.$transaction(async (tx) => {
    const post = await tx.discussionPost.create({
      data: {
        threadId: input.threadId,
        authorId: user.id,
        parentPostId: input.parentPostId ?? null,
        depth,
        bodyMd: input.body.trim(),
        bodyHtml,
        bodyPlain,
      },
      select: { id: true },
    });
    await tx.discussionThread.update({
      where: { id: input.threadId },
      data: { replyCount: { increment: 1 }, lastPostAt: now },
      select: { id: true },
    });
    // Auto-follow: participants keep receiving thread activity.
    await tx.discussionFollow.upsert({
      where: { userId_threadId: { userId: user.id, threadId: input.threadId } },
      create: { userId: user.id, threadId: input.threadId },
      update: {},
      select: { id: true },
    });
    return post;
  });

  // Mentions (outside the transaction — user resolution + notifications).
  await resolveMentionsForPost(user, result.id, input.body, thread.id);

  // Notifications: parent-post author (reply-to-reply) and thread followers.
  if (input.parentPostId) {
    const parent = await db.discussionPost.findUnique({
      where: { id: input.parentPostId },
      select: { authorId: true },
    });
    if (parent && parent.authorId !== user.id) {
      await notifyCommunityUser({
        userId: parent.authorId,
        actorId: user.id,
        type: "COMMUNITY_REPLY",
        title: `${authorName(user)} replied to your post`,
        message: thread.title,
        actionUrl: `/community/discussions/${thread.id}#post-${result.id}`,
      });
    }
  }
  const excludeIds = new Set<string>([user.id]);
  if (input.parentPostId) {
    const parentAuthor = await db.discussionPost.findUnique({
      where: { id: input.parentPostId },
      select: { authorId: true },
    });
    if (parentAuthor) excludeIds.add(parentAuthor.authorId);
  }
  const followers = await db.discussionFollow.findMany({
    where: { threadId: thread.id, userId: { notIn: [...excludeIds] } },
    select: { userId: true },
    take: 100,
  });
  const { filterBlockedRecipients } = await import("@/modules/community/notifications");
  const recipients = await filterBlockedRecipients(user.id, followers.map((f) => f.userId));
  for (const recipient of recipients) {
    await notifyCommunityUser({
      userId: recipient,
      actorId: user.id,
      type: "COMMUNITY_THREAD_ACTIVITY",
      title: `New reply in a discussion you follow`,
      message: thread.title,
      actionUrl: `/community/discussions/${thread.id}#post-${result.id}`,
    });
  }

  return { ok: true, data: { id: result.id } };
}

function authorName(user: SessionUser): string {
  return user.name?.trim() || "A member";
}

/** Resolves @username mentions into rows (blocked targets silently skipped). */
export async function resolveMentionsForPost(
  author: SessionUser,
  postId: string,
  body: string,
  threadId: string,
): Promise<number> {
  const usernames = parseMentions(body);
  if (usernames.length === 0) return 0;
  const users = await db.user.findMany({
    where: { profile: { username: { in: usernames } } },
    select: { id: true },
    take: 10,
  });
  let created = 0;
  for (const target of users) {
    if (target.id === author.id) continue;
    if (await areBlocked(author.id, target.id)) continue;
    const existing = await db.discussionMention.findUnique({
      where: { postId_mentionedUserId: { postId, mentionedUserId: target.id } },
      select: { id: true },
    });
    if (existing) continue;
    await db.discussionMention.create({
      data: { postId, mentionedUserId: target.id, createdById: author.id },
      select: { id: true },
    });
    created += 1;
    await notifyCommunityUser({
      userId: target.id,
      actorId: author.id,
      type: "COMMUNITY_MENTION",
      title: `${authorName(author)} mentioned you`,
      message: "You were mentioned in a community discussion.",
      actionUrl: `/community/discussions/${threadId}#post-${postId}`,
    });
  }
  return created;
}

export async function editPost(
  user: SessionUser,
  postId: string,
  body: string,
): Promise<ServiceResult<{ id: string }>> {
  const post = await db.discussionPost.findUnique({ where: { id: postId }, select: { id: true, authorId: true, status: true } });
  if (!post || post.status === "REMOVED") return { ok: false, code: "NOT_FOUND", message: "Reply not found." };
  if (post.authorId !== user.id && !userCanModerate(user)) {
    return { ok: false, code: "FORBIDDEN", message: "You can only edit your own replies." };
  }
  await db.discussionPost.update({
    where: { id: postId },
    data: {
      bodyMd: body.trim(),
      bodyHtml: renderCommunityMarkdown(body),
      bodyPlain: markdownToPlainText(body),
      editedAt: new Date(),
    },
    select: { id: true },
  });
  return { ok: true, data: { id: postId } };
}

export async function setPostStatus(
  user: SessionUser,
  postId: string,
  removed: boolean,
): Promise<ServiceResult<{ id: string }>> {
  const post = await db.discussionPost.findUnique({
    where: { id: postId },
    select: { id: true, authorId: true, status: true, threadId: true },
  });
  if (!post) return { ok: false, code: "NOT_FOUND", message: "Reply not found." };
  const moderator = userCanModerate(user);
  if (!moderator && post.authorId !== user.id) {
    return { ok: false, code: "FORBIDDEN", message: "You can only delete your own replies." };
  }
  if (!moderator && post.status === "REMOVED") {
    return { ok: false, code: "NOT_FOUND", message: "Reply not found." };
  }
  await db.$transaction(async (tx) => {
    // Counter adjustments only when the status actually changes — restoring
    // an already-visible post (or removing a removed one) must not drift.
    const wasRemoved = post.status === "REMOVED";
    if (removed === wasRemoved) {
      return { id: post.id };
    }
    await tx.discussionPost.update({
      where: { id: postId },
      data: {
        status: removed ? "REMOVED" : "VISIBLE",
        removedAt: removed ? new Date() : null,
        removedById: removed ? user.id : null,
      },
      select: { id: true },
    });
    await tx.discussionThread.update({
      where: { id: post.threadId },
      data: { replyCount: { increment: removed ? -1 : 1 } },
      select: { id: true },
    });
    return { id: post.id };
  });
  return { ok: true, data: { id: postId } };
}

/**
 * Q&A accepted answer: thread author only (moderators arbitrate disputes by
 * other means), QUESTION-type threads only, one accepted post per thread.
 */
export async function acceptAnswer(
  user: SessionUser,
  threadId: string,
  postId: string | null,
): Promise<ServiceResult<{ id: string }>> {
  const thread = await db.discussionThread.findUnique({
    where: { id: threadId },
    select: { id: true, authorId: true, type: true, acceptedPostId: true },
  });
  if (!thread) return { ok: false, code: "NOT_FOUND", message: "Discussion not found." };
  if (thread.type !== "QUESTION") {
    return { ok: false, code: "VALIDATION", message: "Only question discussions accept answers." };
  }
  if (thread.authorId !== user.id && !userCanModerate(user)) {
    return { ok: false, code: "FORBIDDEN", message: "Only the author can accept an answer." };
  }
  if (postId) {
    const post = await db.discussionPost.findUnique({
      where: { id: postId },
      select: { id: true, threadId: true, status: true, authorId: true },
    });
    if (!post || post.threadId !== threadId || post.status !== "VISIBLE") {
      return { ok: false, code: "NOT_FOUND", message: "Reply not found." };
    }
  }
  await db.$transaction(async (tx) => {
    // Clear any previous acceptance, then set the new one (or none).
    if (thread.acceptedPostId) {
      await tx.discussionPost.update({
        where: { id: thread.acceptedPostId },
        data: { acceptedAt: null },
        select: { id: true },
      });
    }
    await tx.discussionThread.update({
      where: { id: threadId },
      data: { acceptedPostId: postId },
      select: { id: true },
    });
    if (postId) {
      await tx.discussionPost.update({
        where: { id: postId },
        data: { acceptedAt: new Date() },
        select: { id: true },
      });
    }
  });
  if (postId) {
    const post = await db.discussionPost.findUnique({
      where: { id: postId },
      select: { authorId: true },
    });
    if (post && post.authorId !== user.id) {
      await notifyCommunityUser({
        userId: post.authorId,
        actorId: user.id,
        type: "COMMUNITY_ANSWER_ACCEPTED",
        title: "Your reply was accepted as the answer",
        message: "Your reply was marked as the accepted answer.",
        actionUrl: `/community/discussions/${threadId}#post-${postId}`,
      });
    }
  }
  return { ok: true, data: { id: threadId } };
}
