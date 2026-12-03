import "server-only";
import { db } from "@/lib/db";
import { userCanModerate } from "@/modules/community/access";
import type { SessionUser } from "@/types/auth";
import type { ReactionKind, ReactionTarget } from "@prisma/client";

/**
 * Community interactions (Phase 10): reactions, bookmarks, follows.
 * Uniqueness is enforced by DB constraints (userId + target); service
 * functions make them idempotent and keep denormalized counters real —
 * counts always come from rows, never invented.
 */

export type InteractionResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "NOT_FOUND" | "FORBIDDEN" | "CONFLICT"; message: string };

/**
 * Sets the viewer's single reaction on a target (same-user duplicates are
 * impossible by the unique constraint; changing the kind updates the row;
 * passing null removes the reaction). Returns the updated reaction count.
 */
export async function setReaction(
  user: SessionUser,
  targetType: ReactionTarget,
  targetId: string,
  reaction: ReactionKind | null,
): Promise<InteractionResult<{ count: number; reaction: ReactionKind | null }>> {
  const target = targetType === "THREAD"
    ? await db.discussionThread.findUnique({ where: { id: targetId }, select: { id: true, status: true, authorId: true } })
    : await db.discussionPost.findUnique({ where: { id: targetId }, select: { id: true, status: true, authorId: true } });
  if (!target || target.status !== "VISIBLE") {
    return { ok: false, code: "NOT_FOUND", message: "Content not found." };
  }
  if (target.authorId === user.id) {
    return { ok: false, code: "FORBIDDEN", message: "You cannot react to your own content." };
  }

  const where =
    targetType === "THREAD"
      ? { userId_targetType_targetId: { userId: user.id, targetType, targetId } }
      : { userId_targetType_targetId: { userId: user.id, targetType, targetId } };

  if (reaction === null) {
    await db.discussionReaction.deleteMany({ where: { userId: user.id, targetType, targetId } });
  } else {
    await db.discussionReaction.upsert({
      where,
      create: { userId: user.id, targetType, targetId, threadId: targetType === "THREAD" ? targetId : null, postId: targetType === "POST" ? targetId : null, reaction },
      update: { reaction },
    });
  }

  const count = await db.discussionReaction.count({ where: { targetType, targetId } });
  return { ok: true, data: { count, reaction } };
}

export async function toggleThreadBookmark(
  user: SessionUser,
  threadId: string,
): Promise<InteractionResult<{ bookmarked: boolean }>> {
  const thread = await db.discussionThread.findUnique({
    where: { id: threadId },
    select: { id: true, status: true },
  });
  if (!thread || thread.status !== "VISIBLE") return { ok: false, code: "NOT_FOUND", message: "Discussion not found." };
  const existing = await db.discussionBookmark.findUnique({
    where: { userId_threadId: { userId: user.id, threadId } },
    select: { id: true },
  });
  if (existing) {
    await db.discussionBookmark.delete({ where: { id: existing.id } });
    return { ok: true, data: { bookmarked: false } };
  }
  await db.discussionBookmark.create({ data: { userId: user.id, threadId }, select: { id: true } });
  return { ok: true, data: { bookmarked: true } };
}

export async function toggleSpaceFollow(
  user: SessionUser,
  spaceId: string,
): Promise<InteractionResult<{ following: boolean }>> {
  const space = await db.communitySpace.findUnique({ where: { id: spaceId }, select: { id: true, status: true } });
  if (!space || space.status !== "ACTIVE") return { ok: false, code: "NOT_FOUND", message: "Space not found." };
  const existing = await db.spaceFollow.findUnique({
    where: { userId_spaceId: { userId: user.id, spaceId } },
    select: { id: true },
  });
  if (existing) {
    await db.spaceFollow.delete({ where: { id: existing.id } });
    return { ok: true, data: { following: false } };
  }
  await db.spaceFollow.create({ data: { userId: user.id, spaceId } });
  return { ok: true, data: { following: true } };
}

export async function toggleThreadFollow(
  user: SessionUser,
  threadId: string,
): Promise<InteractionResult<{ following: boolean }>> {
  const thread = await db.discussionThread.findUnique({ where: { id: threadId }, select: { id: true, status: true } });
  if (!thread || thread.status !== "VISIBLE") return { ok: false, code: "NOT_FOUND", message: "Discussion not found." };
  const existing = await db.discussionFollow.findUnique({
    where: { userId_threadId: { userId: user.id, threadId } },
    select: { id: true },
  });
  if (existing) {
    await db.discussionFollow.delete({ where: { id: existing.id } });
    return { ok: true, data: { following: false } };
  }
  await db.discussionFollow.create({ data: { userId: user.id, threadId } });
  return { ok: true, data: { following: true } };
}

/** Bookmarked discussions (newest bookmark first; removed threads excluded). */
export async function listBookmarks(user: SessionUser, page = 1, pageSize = 15) {
  const where = { userId: user.id, thread: { status: "VISIBLE" as const } };
  const total = await db.discussionBookmark.count({ where });
  const items = await db.discussionBookmark.findMany({
    where,
    include: {
      thread: {
        include: {
          space: { select: { slug: true, name: true } },
          author: { select: { profile: { select: { username: true, displayName: true } } } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return { items, total, page, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

/** Moderators may list hidden (blocked-author) content; helper for admin views. */
export function moderatorView(user: SessionUser): boolean {
  return userCanModerate(user);
}
