import "server-only";
import { db } from "@/lib/db";
import { validateUsername } from "@/modules/community/text";
import type { SessionUser } from "@/types/auth";

/**
 * Community profiles (Phase 10) — username claims, privacy settings and the
 * public profile view. Privacy rules:
 *   - communityVisible=false → the profile page is hidden from other members
 *     (404 for non-staff viewers); the member still participates normally.
 *   - activityVisible=false → the activity list on the profile is replaced by
 *     an honest "kept private" note for other viewers (the owner still sees it).
 *   - Emails, roles, journal data, and any financial data are NEVER part of
 *     the community profile payload.
 */

export type ProfileResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "CONFLICT" | "NOT_FOUND"; message: string };

export interface UpdateCommunityProfileInput {
  username?: string | null;
  interests?: string | null;
  experienceLevel?: string | null;
  communityVisible?: boolean;
  activityVisible?: boolean;
}

export async function updateCommunityProfile(
  user: SessionUser,
  input: UpdateCommunityProfileInput,
): Promise<ProfileResult<{ username: string | null }>> {
  const data: {
    username?: string | null;
    interests?: string | null;
    experienceLevel?: string | null;
    communityVisible?: boolean;
    activityVisible?: boolean;
  } = {};

  if (input.username !== undefined) {
    if (input.username === null) {
      data.username = null;
    } else {
      const check = validateUsername(input.username);
      if (!check.valid) return { ok: false, code: "VALIDATION", message: check.reason ?? "Invalid username." };
      const value = input.username.trim().toLowerCase();
      const conflict = await db.profile.findUnique({ where: { username: value }, select: { userId: true } });
      if (conflict && conflict.userId !== user.id) {
        return { ok: false, code: "CONFLICT", message: "That username is already taken." };
      }
      data.username = value;
    }
  }
  if (input.interests !== undefined) data.interests = input.interests?.trim().slice(0, 200) || null;
  if (input.experienceLevel !== undefined) {
    const allowed = ["BEGINNER", "INTERMEDIATE", "ADVANCED", "NOT_SHARED"];
    const value = input.experienceLevel;
    data.experienceLevel = value && allowed.includes(value) ? value : null;
  }
  if (input.communityVisible !== undefined) data.communityVisible = input.communityVisible;
  if (input.activityVisible !== undefined) data.activityVisible = input.activityVisible;

  await db.profile.upsert({
    where: { userId: user.id },
    create: { userId: user.id, ...data },
    update: data,
    select: { userId: true },
  });
  return { ok: true, data: { username: data.username ?? null } };
}

export interface CommunityProfileView {
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  interests: string | null;
  experienceLevel: string | null;
  joinedAt: Date;
  communityVisible: boolean;
  activityVisible: boolean;
  isSelf: boolean;
  hidden: boolean;
  threads: { id: string; title: string; createdAt: Date; spaceName: string; replyCount: number }[];
  posts: { id: string; threadId: string; threadTitle: string; createdAt: Date; snippet: string }[];
  threadCount: number;
  postCount: number;
  reactionCount: number;
}

/**
 * Public community profile. `hidden=true` means the profile is private
 * (non-staff viewer) — the caller renders an honest "private profile" state
 * instead of leaking any data.
 */
export async function getCommunityProfile(
  viewer: SessionUser,
  username: string,
): Promise<ProfileResult<CommunityProfileView>> {
  const profile = await db.profile.findUnique({
    where: { username: username.toLowerCase() },
    include: { user: { select: { id: true, name: true, createdAt: true, status: true, role: true } } },
  });
  if (!profile || profile.user.status !== "ACTIVE") {
    return { ok: false, code: "NOT_FOUND", message: "Member not found." };
  }
  const isSelf = profile.userId === viewer.id;
  const staff = ["MODERATOR", "ADMIN", "SUPER_ADMIN"].includes(viewer.role);
  const hidden = !profile.communityVisible && !isSelf && !staff;

  const base: CommunityProfileView = {
    username: profile.username,
    displayName: profile.displayName ?? profile.user.name ?? null,
    avatarUrl: profile.avatarUrl,
    bio: profile.bio,
    interests: profile.interests,
    experienceLevel: profile.experienceLevel,
    joinedAt: profile.user.createdAt,
    communityVisible: profile.communityVisible,
    activityVisible: profile.activityVisible,
    isSelf,
    hidden,
    threads: [],
    posts: [],
    threadCount: 0,
    postCount: 0,
    reactionCount: 0,
  };
  if (hidden) return { ok: true, data: base };

  const showActivity = profile.activityVisible || isSelf || staff;
  if (showActivity) {
    const [threads, posts, threadCount, postCount, reactionCount] = await Promise.all([
      db.discussionThread.findMany({
        where: { authorId: profile.userId, status: "VISIBLE" },
        orderBy: { createdAt: "desc" },
        take: 10,
        include: { space: { select: { name: true } } },
      }),
      db.discussionPost.findMany({
        where: { authorId: profile.userId, status: "VISIBLE" },
        orderBy: { createdAt: "desc" },
        take: 10,
        include: { thread: { select: { id: true, title: true } } },
      }),
      db.discussionThread.count({ where: { authorId: profile.userId, status: "VISIBLE" } }),
      db.discussionPost.count({ where: { authorId: profile.userId, status: "VISIBLE" } }),
      db.discussionReaction.count({
        where: {
          OR: [
            { targetType: "THREAD", thread: { authorId: profile.userId } },
            { targetType: "POST", post: { authorId: profile.userId } },
          ],
        },
      }),
    ]);
    base.threads = threads.map((thread) => ({
      id: thread.id,
      title: thread.title,
      createdAt: thread.createdAt,
      spaceName: thread.space.name,
      replyCount: thread.replyCount,
    }));
    base.posts = posts.map((post) => ({
      id: post.id,
      threadId: post.threadId,
      threadTitle: post.thread.title,
      createdAt: post.createdAt,
      snippet: post.bodyPlain.slice(0, 140),
    }));
    base.threadCount = threadCount;
    base.postCount = postCount;
    base.reactionCount = reactionCount;
  }
  return { ok: true, data: base };
}

/** Options for the mention-style member list used by the block page etc. */
export async function findUserIdByUsername(username: string): Promise<string | null> {
  const profile = await db.profile.findUnique({
    where: { username: username.toLowerCase() },
    select: { userId: true },
  });
  return profile?.userId ?? null;
}
