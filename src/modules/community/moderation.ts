import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { notifyCommunityUser } from "@/modules/community/notifications";
import { hasMinimumRole } from "@/modules/auth/roles";
import type { SessionUser } from "@/types/auth";
import type { ModerationActionKind, ReportReason, ReportTargetType } from "@prisma/client";

/**
 * Community moderation (Phase 10): reports, the moderator queue, moderation
 * actions and user blocking.
 *
 * - Every moderator action writes an immutable ModerationAction row AND the
 *   platform audit log (writeAudit) — moderation is fully auditable.
 * - `community:moderate` (MODERATOR+) is enforced here in the service layer;
 *   community bans additionally require ADMIN rank.
 * - Reports dedupe per reporter+target while OPEN (re-reporting after
 *   dismissal is allowed).
 */

export type ModResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "NOT_FOUND" | "FORBIDDEN" | "CONFLICT" | "VALIDATION"; message: string };

function canModerate(user: SessionUser): boolean {
  return hasMinimumRole(user as never, "MODERATOR");
}

export interface CreateReportInput {
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  details?: string;
}

export async function createReport(
  user: SessionUser,
  input: CreateReportInput,
): Promise<ModResult<{ id: string }>> {
  // Validate the target exists and capture the reported user for the queue.
  let threadId: string | null = null;
  let postId: string | null = null;
  let reportedUserId: string | null = null;

  if (input.targetType === "THREAD") {
    const thread = await db.discussionThread.findUnique({ where: { id: input.targetId }, select: { id: true, authorId: true, status: true } });
    if (!thread || thread.status === "REMOVED") return { ok: false, code: "NOT_FOUND", message: "Discussion not found." };
    threadId = thread.id;
    reportedUserId = thread.authorId;
  } else if (input.targetType === "POST") {
    const post = await db.discussionPost.findUnique({ where: { id: input.targetId }, select: { id: true, authorId: true, status: true, threadId: true } });
    if (!post || post.status === "REMOVED") return { ok: false, code: "NOT_FOUND", message: "Reply not found." };
    postId = post.id;
    threadId = post.threadId;
    reportedUserId = post.authorId;
  } else {
    const target = await db.user.findUnique({ where: { id: input.targetId }, select: { id: true } });
    if (!target) return { ok: false, code: "NOT_FOUND", message: "Member not found." };
    if (target.id === user.id) return { ok: false, code: "VALIDATION", message: "You cannot report yourself." };
    reportedUserId = target.id;
  }

  // One OPEN report per reporter per target.
  const openDuplicate = await db.communityReport.findFirst({
    where: { reporterId: user.id, targetType: input.targetType, targetId: input.targetId, status: "OPEN" },
    select: { id: true },
  });
  if (openDuplicate) {
    return { ok: false, code: "CONFLICT", message: "You have already reported this — a moderator will review it." };
  }

  const report = await db.communityReport.create({
    data: {
      reporterId: user.id,
      targetType: input.targetType,
      targetId: input.targetId,
      threadId,
      postId,
      reportedUserId,
      reason: input.reason,
      details: input.details?.slice(0, 1000),
    },
    select: { id: true },
  });
  return { ok: true, data: { id: report.id } };
}

export async function listReportQueue(user: SessionUser, status: "OPEN" | "ACTIONED" | "DISMISSED" | "ALL" = "OPEN") {
  if (!canModerate(user)) return [];
  return db.communityReport.findMany({
    where: status === "ALL" ? {} : { status },
    include: {
      reporter: { select: { id: true, name: true, profile: { select: { username: true } } } },
      reviewedBy: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "asc" },
    take: 100,
  });
}

export interface ResolveReportInput {
  reportId: string;
  resolutionNote?: string;
  /** Optional moderation to perform while resolving. */
  action?: {
    kind: ModerationActionKind;
    reason?: string;
  };
}

/** Reviews a report: dismiss it, or action it (remove content / warn / suspend / ban). */
export async function resolveReport(
  moderator: SessionUser,
  input: ResolveReportInput,
): Promise<ModResult<{ reportId: string; actionKind: ModerationActionKind | "DISMISSED" }>> {
  if (!canModerate(moderator)) return { ok: false, code: "FORBIDDEN", message: "Moderator access required." };

  const report = await db.communityReport.findUnique({
    where: { id: input.reportId },
    select: { id: true, targetType: true, targetId: true, threadId: true, postId: true, reportedUserId: true, status: true },
  });
  if (!report) return { ok: false, code: "NOT_FOUND", message: "Report not found." };
  if (report.status !== "OPEN") return { ok: false, code: "CONFLICT", message: "This report was already reviewed." };

  if (!input.action || input.action.kind === "DISMISS_REPORT") {
    await db.$transaction(async (tx) => {
      await tx.communityReport.update({
        where: { id: report.id },
        data: {
          status: "DISMISSED",
          reviewedById: moderator.id,
          reviewedAt: new Date(),
          resolutionNote: input.resolutionNote?.slice(0, 1000),
        },
      });
      await tx.moderationAction.create({
        data: {
          moderatorId: moderator.id,
          action: "DISMISS_REPORT",
          targetType: report.targetType,
          threadId: report.threadId,
          postId: report.postId,
          targetUserId: report.reportedUserId,
          reportId: report.id,
          reason: input.resolutionNote?.slice(0, 500),
        },
      });
    });
    await writeAudit({
      actorId: moderator.id,
      actorEmail: moderator.email,
      action: "community.report.dismiss",
      targetType: "communityReport",
      targetId: report.id,
      metadata: { reason: input.resolutionNote ?? null },
    });
    return { ok: true, data: { reportId: report.id, actionKind: "DISMISSED" } };
  }

  const kind = input.action.kind;
  const ban = kind === "BAN_USER";
  if (ban && !hasMinimumRole(moderator as never, "ADMIN")) {
    return { ok: false, code: "FORBIDDEN", message: "Community bans require an admin." };
  }

  const actionTargetUserId = report.reportedUserId;

  await db.$transaction(async (tx) => {
    // Content actions.
    if (kind === "REMOVE_THREAD" && report.threadId) {
      await tx.discussionThread.update({
        where: { id: report.threadId },
        data: { status: "REMOVED", removedAt: new Date(), removedById: moderator.id },
      });
    }
    if (kind === "RESTORE_THREAD" && report.threadId) {
      await tx.discussionThread.update({
        where: { id: report.threadId },
        data: { status: "VISIBLE", removedAt: null, removedById: null },
      });
    }
    if (kind === "REMOVE_POST" && report.postId) {
      const post = await tx.discussionPost.findUnique({ where: { id: report.postId }, select: { threadId: true, status: true } });
      if (post && post.status === "VISIBLE") {
        await tx.discussionPost.update({
          where: { id: report.postId },
          data: { status: "REMOVED", removedAt: new Date(), removedById: moderator.id },
        });
        await tx.discussionThread.update({
          where: { id: post.threadId },
          data: { replyCount: { decrement: 1 } },
        });
      }
    }
    if (kind === "RESTORE_POST" && report.postId) {
      const post = await tx.discussionPost.findUnique({ where: { id: report.postId }, select: { threadId: true, status: true } });
      if (post && post.status === "REMOVED") {
        await tx.discussionPost.update({
          where: { id: report.postId },
          data: { status: "VISIBLE", removedAt: null, removedById: null },
        });
        await tx.discussionThread.update({
          where: { id: post.threadId },
          data: { replyCount: { increment: 1 } },
        });
      }
    }
    // Member actions.
    if (kind === "SUSPEND_COMMUNITY_ACCESS" && report.reportedUserId) {
      await tx.profile.update({
        where: { userId: report.reportedUserId },
        data: { communityStatus: "SUSPENDED", communitySuspendedUntil: null },
      });
    }
    if (kind === "LIFT_COMMUNITY_SUSPENSION" && report.reportedUserId) {
      await tx.profile.update({
        where: { userId: report.reportedUserId },
        data: { communityStatus: "ACTIVE", communitySuspendedUntil: null },
      });
    }
    if (kind === "BAN_USER" && report.reportedUserId) {
      await tx.profile.update({
        where: { userId: report.reportedUserId },
        data: { communityStatus: "BANNED", communitySuspendedUntil: null },
      });
    }
    if (kind === "UNBAN_USER" && report.reportedUserId) {
      await tx.profile.update({
        where: { userId: report.reportedUserId },
        data: { communityStatus: "ACTIVE", communitySuspendedUntil: null },
      });
    }

    await tx.communityReport.update({
      where: { id: report.id },
      data: {
        status: "ACTIONED",
        reviewedById: moderator.id,
        reviewedAt: new Date(),
        resolutionNote: input.resolutionNote?.slice(0, 1000),
        actionId: kind,
      },
    });
    await tx.moderationAction.create({
      data: {
        moderatorId: moderator.id,
        action: kind,
        targetType: report.targetType,
        threadId: report.threadId,
        postId: report.postId,
        targetUserId: actionTargetUserId,
        reportId: report.id,
        reason: input.action?.reason?.slice(0, 500) ?? input.resolutionNote?.slice(0, 500),
      },
    });
  });

  await writeAudit({
    actorId: moderator.id,
    actorEmail: moderator.email,
    action: `community.${kind.toLowerCase()}`,
    targetType: "communityReport",
    targetId: report.id,
    targetEmail: null,
    metadata: { targetType: report.targetType, targetId: report.targetId, threadId: report.threadId, postId: report.postId },
  });

  // Moderator notice to the reported member (never for dismissals above).
  if (actionTargetUserId) {
    const notice: Record<string, string> = {
      REMOVE_THREAD: "One of your discussions was removed by a moderator.",
      REMOVE_POST: "One of your replies was removed by a moderator.",
      WARN_USER: "You received a community warning from a moderator.",
      SUSPEND_COMMUNITY_ACCESS: "Your community posting privileges have been suspended.",
      BAN_USER: "Your community access has been banned by an admin.",
    };
    const message = notice[kind];
    if (message) {
      await notifyCommunityUser({
        userId: actionTargetUserId,
        actorId: moderator.id,
        type: "COMMUNITY_MODERATION",
        title: "Community moderation notice",
        message: `${message}${input.action?.reason ? ` Reason: ${input.action.reason}` : ""}`,
        actionUrl: "/community/guidelines",
      });
    }
  }

  return { ok: true, data: { reportId: report.id, actionKind: kind } };
}

/** Direct moderation actions outside the report queue (pin/lock/warn/…). */
export async function performModerationAction(
  moderator: SessionUser,
  input: {
    kind: ModerationActionKind;
    threadId?: string;
    postId?: string;
    targetUserId?: string;
    reason?: string;
  },
): Promise<ModResult<{ id: string }>> {
  if (!canModerate(moderator)) return { ok: false, code: "FORBIDDEN", message: "Moderator access required." };
  const ban = input.kind === "BAN_USER" || input.kind === "UNBAN_USER";
  if (ban && !hasMinimumRole(moderator as never, "ADMIN")) {
    return { ok: false, code: "FORBIDDEN", message: "Community bans require an admin." };
  }

  await db.$transaction(async (tx) => {
    if (input.kind === "PIN_THREAD" && input.threadId) {
      await tx.discussionThread.update({ where: { id: input.threadId }, data: { pinned: true } });
    }
    if (input.kind === "UNPIN_THREAD" && input.threadId) {
      await tx.discussionThread.update({ where: { id: input.threadId }, data: { pinned: false } });
    }
    if (input.kind === "LOCK_THREAD" && input.threadId) {
      await tx.discussionThread.update({ where: { id: input.threadId }, data: { locked: true } });
    }
    if (input.kind === "UNLOCK_THREAD" && input.threadId) {
      await tx.discussionThread.update({ where: { id: input.threadId }, data: { locked: false } });
    }
    if (input.kind === "REMOVE_THREAD" && input.threadId) {
      await tx.discussionThread.update({
        where: { id: input.threadId },
        data: { status: "REMOVED", removedAt: new Date(), removedById: moderator.id },
      });
    }
    if (input.kind === "RESTORE_THREAD" && input.threadId) {
      await tx.discussionThread.update({
        where: { id: input.threadId },
        data: { status: "VISIBLE", removedAt: null, removedById: null },
      });
    }
    if (input.kind === "REMOVE_POST" && input.postId) {
      const post = await tx.discussionPost.findUnique({ where: { id: input.postId }, select: { threadId: true, status: true } });
      if (post && post.status === "VISIBLE") {
        await tx.discussionPost.update({
          where: { id: input.postId },
          data: { status: "REMOVED", removedAt: new Date(), removedById: moderator.id },
        });
        await tx.discussionThread.update({ where: { id: post.threadId }, data: { replyCount: { decrement: 1 } } });
      }
    }
    if (input.kind === "RESTORE_POST" && input.postId) {
      const post = await tx.discussionPost.findUnique({ where: { id: input.postId }, select: { threadId: true, status: true } });
      if (post && post.status === "REMOVED") {
        await tx.discussionPost.update({
          where: { id: input.postId },
          data: { status: "VISIBLE", removedAt: null, removedById: null },
        });
        await tx.discussionThread.update({ where: { id: post.threadId }, data: { replyCount: { increment: 1 } } });
      }
    }
    if (input.kind === "SUSPEND_COMMUNITY_ACCESS" && input.targetUserId) {
      await tx.profile.update({
        where: { userId: input.targetUserId },
        data: { communityStatus: "SUSPENDED", communitySuspendedUntil: null },
      });
    }
    if (input.kind === "LIFT_COMMUNITY_SUSPENSION" && input.targetUserId) {
      await tx.profile.update({
        where: { userId: input.targetUserId },
        data: { communityStatus: "ACTIVE", communitySuspendedUntil: null },
      });
    }
    if (input.kind === "BAN_USER" && input.targetUserId) {
      await tx.profile.update({
        where: { userId: input.targetUserId },
        data: { communityStatus: "BANNED", communitySuspendedUntil: null },
      });
    }
    if (input.kind === "UNBAN_USER" && input.targetUserId) {
      await tx.profile.update({
        where: { userId: input.targetUserId },
        data: { communityStatus: "ACTIVE", communitySuspendedUntil: null },
      });
    }
    await tx.moderationAction.create({
      data: {
        moderatorId: moderator.id,
        action: input.kind,
        targetType: input.threadId ? "THREAD" : input.postId ? "POST" : "USER",
        threadId: input.threadId,
        postId: input.postId,
        targetUserId: input.targetUserId,
        reason: input.reason?.slice(0, 500),
      },
    });
  });

  await writeAudit({
    actorId: moderator.id,
    actorEmail: moderator.email,
    action: `community.${input.kind.toLowerCase()}`,
    targetType: input.threadId ? "communityThread" : input.postId ? "communityPost" : "user",
    targetId: input.threadId ?? input.postId ?? input.targetUserId,
    metadata: { reason: input.reason ?? null },
  });

  if (input.targetUserId) {
    const notice: Partial<Record<ModerationActionKind, string>> = {
      WARN_USER: "You received a community warning from a moderator.",
      SUSPEND_COMMUNITY_ACCESS: "Your community posting privileges have been suspended.",
      LIFT_COMMUNITY_SUSPENSION: "Your community suspension has been lifted.",
      BAN_USER: "Your community access has been banned by an admin.",
      UNBAN_USER: "Your community ban has been lifted.",
    };
    const message = notice[input.kind];
    if (message) {
      await notifyCommunityUser({
        userId: input.targetUserId,
        actorId: moderator.id,
        type: "COMMUNITY_MODERATION",
        title: "Community moderation notice",
        message: `${message}${input.reason ? ` Reason: ${input.reason}` : ""}`,
        actionUrl: "/community/guidelines",
      });
    }
  }

  return { ok: true, data: { id: input.kind } };
}

export async function listModerationHistory(
  moderator: SessionUser,
  filter: { action?: ModerationActionKind; targetUserId?: string } = {},
) {
  if (!canModerate(moderator)) return [];
  return db.moderationAction.findMany({
    where: {
      ...(filter.action ? { action: filter.action } : {}),
      ...(filter.targetUserId ? { targetUserId: filter.targetUserId } : {}),
    },
    include: { moderator: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

// --- Blocking ----------------------------------------------------------------

export async function blockUser(
  user: SessionUser,
  targetUserId: string,
): Promise<ModResult<{ blocked: boolean }>> {
  if (user.id === targetUserId) return { ok: false, code: "VALIDATION", message: "You cannot block yourself." };
  const target = await db.user.findUnique({ where: { id: targetUserId }, select: { id: true } });
  if (!target) return { ok: false, code: "NOT_FOUND", message: "Member not found." };
  const existing = await db.communityBlock.findUnique({
    where: { blockerId_blockedId: { blockerId: user.id, blockedId: targetUserId } },
    select: { id: true },
  });
  if (existing) return { ok: true, data: { blocked: true } };
  await db.communityBlock.create({ data: { blockerId: user.id, blockedId: targetUserId } });
  return { ok: true, data: { blocked: true } };
}

export async function unblockUser(
  user: SessionUser,
  targetUserId: string,
): Promise<ModResult<{ blocked: boolean }>> {
  await db.communityBlock.deleteMany({
    where: { blockerId: user.id, blockedId: targetUserId },
  });
  return { ok: true, data: { blocked: false } };
}

export async function listBlocks(user: SessionUser) {
  return db.communityBlock.findMany({
    where: { blockerId: user.id },
    include: { blocked: { select: { id: true, name: true, profile: { select: { username: true, displayName: true } } } } },
    orderBy: { createdAt: "desc" },
  });
}
