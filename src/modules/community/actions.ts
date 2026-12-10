"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { fail, ok, type ApiResult } from "@/types/api";
import type { FormState } from "@/types/actions";
import { ensureCommunitySettings } from "@/modules/community/spaces";
import { userCanModerate, resolveCommunityGate } from "@/modules/community/access";
import { normalizeTags, validateDiscussionTitle, validateDiscussionBody, validateUsername } from "@/modules/community/text";
import {
  createThread, editThread, setThreadStatus,
  type CreateThreadInput,
} from "@/modules/community/threads";
import {
  createPost, editPost, setPostStatus, acceptAnswer,
} from "@/modules/community/posts";
import {
  setReaction, toggleThreadBookmark, toggleSpaceFollow, toggleThreadFollow,
} from "@/modules/community/interactions";
import {
  createReport, resolveReport, performModerationAction, blockUser, unblockUser,
} from "@/modules/community/moderation";
import { updateCommunityProfile } from "@/modules/community/profiles";
import type { DiscussionType, ModerationActionKind, ReactionKind, ReportReason, ReportTargetType } from "@prisma/client";

/**
 * Community server actions (Phase 10). Identity comes from the session only;
 * every mutation re-checks access server-side (spaces, course threads,
 * community standing, blocking), applies rate limits, validates with Zod,
 * and renders markdown to sanitized HTML inside the service layer.
 */

const DISCUSSION_TYPES: DiscussionType[] = [
  "GENERAL", "QUESTION", "EDUCATIONAL_ANALYSIS", "STRATEGY_DISCUSSION", "ANNOUNCEMENT", "COURSE_QUESTION",
];

const threadSchema = z.object({
  spaceId: z.string().min(1),
  title: z.string().trim().min(8).max(140),
  type: z.enum(DISCUSSION_TYPES as [DiscussionType, ...DiscussionType[]]),
  body: z.string().trim().min(20).max(8000),
  tags: z.array(z.string()).max(10).optional(),
  lessonId: z.string().optional().nullable(),
});

const postSchema = z.object({
  threadId: z.string().min(1),
  body: z.string().trim().min(10).max(8000),
  parentPostId: z.string().optional().nullable(),
});

const reactionSchema = z.object({
  targetType: z.enum(["THREAD", "POST"]),
  targetId: z.string().min(1),
  reaction: z.enum(["HELPFUL", "INSIGHTFUL", "SUPPORT"]).nullable(),
});

const reportSchema = z.object({
  targetType: z.enum(["THREAD", "POST", "USER"]),
  targetId: z.string().min(1),
  reason: z.enum([
    "SPAM", "SCAM", "HARASSMENT", "ABUSIVE_CONTENT", "MISLEADING_FINANCIAL_CLAIMS",
    "PRIVACY_VIOLATION", "INAPPROPRIATE_CONTENT", "OTHER",
  ] as [ReportReason, ...ReportReason[]]),
  details: z.string().trim().max(1000).optional(),
});

const profileSchema = z.object({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_-]{3,20}$/, "3-20 lowercase letters, numbers, dashes or underscores.").or(z.literal("")),
  interests: z.string().trim().max(200).optional(),
  experienceLevel: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED", "NOT_SHARED"]).optional(),
  communityVisible: z.boolean().optional(),
  activityVisible: z.boolean().optional(),
});

function revalidateThread(threadId: string) {
  revalidatePath(`/community/discussions/${threadId}`);
  revalidatePath("/community");
}

// --- Discussions -------------------------------------------------------------

export async function createDiscussionAction(input: {
  spaceId: string;
  title: string;
  type: string;
  body: string;
  tags?: string[];
  lessonId?: string | null;
}): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/community/new");
  const limiter = await rateLimit(`community:thread:${user.id}`, API_RATE_LIMITS.communityThread);
  if (!limiter.allowed) return fail("RATE_LIMITED", "You are creating discussions too quickly — try again later.");

  const settings = await ensureCommunitySettings();
  if (!settings.postingEnabled) return fail("FORBIDDEN", "Community posting is currently closed by the moderators.");

  const parsed = threadSchema.safeParse(input);
  if (!parsed.success) {
    return fail("VALIDATION", "Check the discussion form.", flattenIssues(parsed.error));
  }
  if (!validateDiscussionTitle(parsed.data.title) || !validateDiscussionBody(parsed.data.body)) {
    return fail("VALIDATION", "Title must be 8-140 characters and the body 20-8000 characters.");
  }
  // ANNOUNCEMENT threads are staff-only (Academy Announcements space).
  if (parsed.data.type === "ANNOUNCEMENT" && !userCanModerate(user)) {
    return fail("FORBIDDEN", "Only instructors and moderators can post announcements.");
  }

  const payload: CreateThreadInput = {
    spaceId: parsed.data.spaceId,
    title: parsed.data.title,
    type: parsed.data.type,
    body: parsed.data.body,
    tags: normalizeTags(parsed.data.tags ?? []),
    lessonId: parsed.data.lessonId ?? null,
  };
  const result = await createThread(user, payload);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/community");
  revalidatePath(`/community/spaces`);
  return ok({ id: result.data.id });
}

export async function editDiscussionAction(input: {
  threadId: string;
  title?: string;
  body?: string;
  tags?: string[];
}): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/community");
  const limiter = await rateLimit(`community:mutate:${user.id}`, API_RATE_LIMITS.communityMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many changes this hour — try again later.");
  if (input.title !== undefined && !validateDiscussionTitle(input.title)) {
    return fail("VALIDATION", "Title must be 8-140 characters.");
  }
  if (input.body !== undefined && !validateDiscussionBody(input.body)) {
    return fail("VALIDATION", "Body must be 20-8000 characters.");
  }
  const result = await editThread(user, input.threadId, {
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.body !== undefined ? { body: input.body } : {}),
    ...(input.tags !== undefined ? { tags: normalizeTags(input.tags) } : {}),
  });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidateThread(input.threadId);
  return ok({ id: result.data.id });
}

export async function deleteDiscussionAction(threadId: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/community");
  const result = await setThreadStatus(user, threadId, true);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/community");
  return ok({ id: result.data.id });
}

export async function moderateThreadAction(input: {
  kind: "PIN" | "UNPIN" | "LOCK" | "UNLOCK" | "REMOVE" | "RESTORE";
  threadId: string;
  reason?: string;
}): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/admin/community");
  const map: Record<string, ModerationActionKind> = {
    PIN: "PIN_THREAD", UNPIN: "UNPIN_THREAD", LOCK: "LOCK_THREAD",
    UNLOCK: "UNLOCK_THREAD", REMOVE: "REMOVE_THREAD", RESTORE: "RESTORE_THREAD",
  };
  const result = await performModerationAction(user, {
    kind: map[input.kind] as ModerationActionKind,
    threadId: input.threadId,
    reason: input.reason,
  });
  if (!result.ok) return fail(result.code as "FORBIDDEN", result.message);
  revalidateThread(input.threadId);
  return ok({ id: input.threadId });
}

// --- Replies -----------------------------------------------------------------

export async function createReplyAction(input: {
  threadId: string;
  body: string;
  parentPostId?: string | null;
}): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/community");
  const limiter = await rateLimit(`community:post:${user.id}`, API_RATE_LIMITS.communityPost);
  if (!limiter.allowed) return fail("RATE_LIMITED", "You are posting too quickly — try again later.");

  const settings = await ensureCommunitySettings();
  if (!settings.postingEnabled) return fail("FORBIDDEN", "Community posting is currently closed by the moderators.");

  const parsed = postSchema.safeParse(input);
  if (!parsed.success) {
    return fail("VALIDATION", "Check your reply.", flattenIssues(parsed.error));
  }
  const result = await createPost(user, {
    threadId: parsed.data.threadId,
    body: parsed.data.body,
    parentPostId: parsed.data.parentPostId ?? null,
  });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidateThread(input.threadId);
  return ok({ id: result.data.id });
}

export async function editReplyAction(input: { postId: string; body: string; threadId: string }): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/community");
  const limiter = await rateLimit(`community:mutate:${user.id}`, API_RATE_LIMITS.communityMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many changes this hour — try again later.");
  const parsed = z.string().trim().min(10).max(8000).safeParse(input.body);
  if (!parsed.success) return fail("VALIDATION", "Reply must be 10-8000 characters.");
  const result = await editPost(user, input.postId, parsed.data);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidateThread(input.threadId);
  return ok({ id: result.data.id });
}

export async function deleteReplyAction(input: { postId: string; threadId: string }): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/community");
  const result = await setPostStatus(user, input.postId, true);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidateThread(input.threadId);
  return ok({ id: result.data.id });
}

export async function acceptAnswerAction(input: {
  threadId: string;
  postId: string | null;
}): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/community");
  const result = await acceptAnswer(user, input.threadId, input.postId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidateThread(input.threadId);
  return ok({ id: result.data.id });
}

// --- Reactions / bookmarks / follows ------------------------------------------

export async function setReactionAction(input: {
  targetType: "THREAD" | "POST";
  targetId: string;
  reaction: "HELPFUL" | "INSIGHTFUL" | "SUPPORT" | null;
  threadId: string;
}): Promise<ApiResult<{ count: number; reaction: string | null }>> {
  const user = await requireAuthenticatedUser("/community");
  const limiter = await rateLimit(`community:react:${user.id}`, API_RATE_LIMITS.communityReact);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many reactions this hour — try again later.");
  const parsed = reactionSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION", "Invalid reaction.");
  const gate = await resolveCommunityGate(user);
  if (!gate.allowed) return fail("FORBIDDEN", "Your community privileges are suspended.");
  const result = await setReaction(
    user,
    parsed.data.targetType as "THREAD" | "POST",
    parsed.data.targetId,
    parsed.data.reaction as ReactionKind | null,
  );
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidateThread(input.threadId);
  return ok({ count: result.data.count, reaction: result.data.reaction });
}

export async function toggleBookmarkAction(threadId: string): Promise<ApiResult<{ bookmarked: boolean }>> {
  const user = await requireAuthenticatedUser("/community");
  const result = await toggleThreadBookmark(user, threadId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/community/bookmarks");
  revalidateThread(threadId);
  return ok(result.data);
}

export async function toggleSpaceFollowAction(spaceId: string): Promise<ApiResult<{ following: boolean }>> {
  const user = await requireAuthenticatedUser("/community");
  const result = await toggleSpaceFollow(user, spaceId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/community/spaces");
  return ok(result.data);
}

export async function toggleThreadFollowAction(threadId: string): Promise<ApiResult<{ following: boolean }>> {
  const user = await requireAuthenticatedUser("/community");
  const result = await toggleThreadFollow(user, threadId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidateThread(threadId);
  return ok(result.data);
}

// --- Reports -----------------------------------------------------------------

export async function createReportAction(input: {
  targetType: "THREAD" | "POST" | "USER";
  targetId: string;
  reason: ReportReason;
  details?: string;
}): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/community");
  const limiter = await rateLimit(`community:report:${user.id}`, API_RATE_LIMITS.communityReport);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many reports this hour — try again later.");
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION", "Invalid report.");
  const result = await createReport(user, {
    targetType: parsed.data.targetType as ReportTargetType,
    targetId: parsed.data.targetId,
    reason: parsed.data.reason,
    details: parsed.data.details,
  });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  return ok(result.data);
}

// --- Blocking ----------------------------------------------------------------

export async function blockUserAction(userId: string): Promise<ApiResult<{ blocked: boolean }>> {
  const user = await requireAuthenticatedUser("/community");
  const limiter = await rateLimit(`community:block:${user.id}`, API_RATE_LIMITS.communityMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many changes this hour — try again later.");
  const result = await blockUser(user, userId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/community/settings/blocked");
  return ok(result.data);
}

export async function unblockUserAction(userId: string): Promise<ApiResult<{ blocked: boolean }>> {
  const user = await requireAuthenticatedUser("/community");
  const result = await unblockUser(user, userId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/community/settings/blocked");
  return ok(result.data);
}

// --- Community profile ---------------------------------------------------------

export async function saveCommunityProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/profile");
  const limiter = await rateLimit(`community:profile:${user.id}`, API_RATE_LIMITS.communityProfile);
  if (!limiter.allowed) {
    return { status: "error", message: "Too many updates this hour — try again later." };
  }
  const rawUsername = String(formData.get("username") ?? "").trim().toLowerCase();
  let username: string | null = null;
  if (rawUsername.length > 0) {
    const check = validateUsername(rawUsername);
    if (!check.valid) return { status: "error", message: check.reason ?? "Invalid username." };
    username = rawUsername;
  }
  const parsed = profileSchema.safeParse({
    username: rawUsername || undefined,
    interests: String(formData.get("interests") ?? "").trim() || undefined,
    experienceLevel: String(formData.get("experienceLevel") ?? "") || undefined,
    communityVisible: formData.get("communityVisible") === "on",
    activityVisible: formData.get("activityVisible") === "on",
  });
  if (!parsed.success) {
    return { status: "error", message: "Check the community profile fields.", fieldErrors: flattenIssues(parsed.error) };
  }
  const result = await updateCommunityProfile(user, {
    username: username ?? null,
    interests: parsed.data.interests ?? null,
    experienceLevel: parsed.data.experienceLevel,
    communityVisible: parsed.data.communityVisible,
    activityVisible: parsed.data.activityVisible,
  });
  if (!result.ok) {
    return { status: "error", message: result.message };
  }
  revalidatePath("/dashboard/profile");
  return { status: "success", message: "Community profile saved." };
}

// --- Admin: reports & members --------------------------------------------------

export async function resolveReportAction(input: {
  reportId: string;
  resolutionNote?: string;
  actionKind?: ModerationActionKind | "DISMISS";
  reason?: string;
}): Promise<ApiResult<{ reportId: string; actionKind: string }>> {
  const moderator = await requireAuthenticatedUser("/admin/community/reports");
  const limiter = await rateLimit(`community:moderate:${moderator.id}`, API_RATE_LIMITS.communityMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many moderation actions this hour — try again later.");
  const result = await resolveReport(moderator, {
    reportId: input.reportId,
    resolutionNote: input.resolutionNote,
    ...(input.actionKind && input.actionKind !== "DISMISS"
      ? { action: { kind: input.actionKind as ModerationActionKind, reason: input.reason } }
      : {}),
  });

  if (!result.ok) return fail(result.code as "FORBIDDEN", result.message);
  revalidatePath("/admin/community/reports");
  revalidatePath("/admin/community/moderation");
  return ok({ reportId: result.data.reportId, actionKind: result.data.actionKind });
}

export async function moderateMemberAction(input: {
  userId: string;
  kind: "WARN_USER" | "SUSPEND_COMMUNITY_ACCESS" | "LIFT_COMMUNITY_SUSPENSION" | "BAN_USER" | "UNBAN_USER";
  reason?: string;
}): Promise<ApiResult<{ id: string }>> {
  const moderator = await requireAuthenticatedUser("/admin/community/members");
  const limiter = await rateLimit(`community:moderate:${moderator.id}`, API_RATE_LIMITS.communityMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many moderation actions this hour — try again later.");
  const result = await performModerationAction(moderator, {
    kind: input.kind as ModerationActionKind,
    targetUserId: input.userId,
    reason: input.reason,
  });
  if (!result.ok) return fail(result.code as "FORBIDDEN", result.message);
  revalidatePath("/admin/community/members");
  revalidatePath("/admin/community/moderation");
  return ok({ id: input.userId });
}

function flattenIssues(error: z.ZodError): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    (fields[key] ??= []).push(issue.message);
  }
  return fields;
}
