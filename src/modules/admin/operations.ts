import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { getRequestCorrelationId } from "@/lib/request-context";
import { createNotification } from "@/lib/notifications";
import { hasPermission, hasMinimumRole, isAdmin } from "@/modules/auth/roles";
import { logger } from "@/lib/logger";
import type { SessionUser } from "@/types/auth";
import { Prisma } from "@prisma/client";
import type { ContentReviewStatus, ApprovalRequestStatus } from "@prisma/client";

/**
 * Phase 14 — admin operations: internal notes, two-person approval requests,
 * and content governance over the EXISTING course lifecycle (CourseStatus
 * DRAFT → IN_REVIEW → PUBLISHED/ARCHIVED).
 */

const log = logger.child("admin:operations");

export type OpsResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT"; message: string };

// --- Internal admin notes (audited; only ADMIN+ can read note entries) ---------

export async function addAdminNote(actor: SessionUser, input: { userId: string; note: string }): Promise<OpsResult<{ id: string }>> {
  if (!hasMinimumRole(actor, "ADMIN")) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  if (input.note.trim().length < 3 || input.note.trim().length > 1000) return { ok: false, code: "VALIDATION", message: "Notes must be 3-1000 characters." };
  const target = await db.user.findUnique({ where: { id: input.userId }, select: { id: true, email: true } });
  if (!target) return { ok: false, code: "NOT_FOUND", message: "User not found." };
  const entry = await writeAudit({
    correlationId: await getRequestCorrelationId(),
    actorId: actor.id, actorEmail: actor.email,
    action: "users.admin_note_added", targetType: "user", targetId: target.id, targetEmail: target.email,
    metadata: { note: input.note.trim() }, reason: "Internal administrative note",
  });
  return { ok: true, data: { id: entry?.id ?? "unrecorded" } };
}

export async function listAdminNotes(actor: SessionUser, userId: string): Promise<OpsResult<{ id: string; note: string; actorEmail: string | null; createdAt: Date }[]>> {
  if (!hasMinimumRole(actor, "ADMIN")) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  const entries = await db.auditLog.findMany({
    where: { action: "users.admin_note_added", targetId: userId },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return {
    ok: true,
    data: entries.map((entry) => ({
      id: entry.id,
      note: String((entry.metadata as { note?: string } | null)?.note ?? ""),
      actorEmail: entry.actorEmail,
      createdAt: entry.createdAt,
    })),
  };
}

// --- Two-person approval requests -------------------------------------------------

export async function createApprovalRequest(
  actor: SessionUser,
  input: { kind: "GRANT_SUPER_ADMIN" | "CRITICAL_FLAG" | "CRITICAL_SETTING"; targetId?: string; targetLabel?: string; payload?: Prisma.InputJsonValue; reason: string },
): Promise<OpsResult<{ id: string }>> {
  if (!isAdmin(actor)) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  if (input.reason.trim().length < 10) return { ok: false, code: "VALIDATION", message: "A reason of at least 10 characters is required." };
  const request = await db.adminApprovalRequest.create({
    data: {
      kind: input.kind,
      targetId: input.targetId ?? null,
      targetLabel: input.targetLabel ?? null,
      payload: input.payload ?? Prisma.JsonNull,
      reason: input.reason.trim(),
      requesterId: actor.id,
    },
    select: { id: true },
  });
  await writeAudit({
    correlationId: await getRequestCorrelationId(),
    actorId: actor.id, actorEmail: actor.email,
    action: `admin.approval.requested`, targetType: "adminApprovalRequest", targetId: request.id,
    metadata: { kind: input.kind, targetId: input.targetId }, reason: input.reason.trim(),
  });
  // Notify other admins (never the requester as approver).
  const admins = await db.user.findMany({ where: { role: "SUPER_ADMIN", id: { not: actor.id } }, select: { id: true }, take: 10 });
  if (admins.length === 0 && input.kind === "GRANT_SUPER_ADMIN") {
    // No other super admin exists to approve — surface as pending only.
    return { ok: true, data: { id: request.id } };
  }
  for (const admin of admins) {
    await createNotification({
      userId: admin.id, type: "ANNOUNCEMENT",
      title: "Approval request pending",
      message: `${actor.email ?? "An admin"} requested: ${input.kind.replaceAll("_", " ").toLowerCase()}.`,
      actionUrl: "/admin/roles",
    }).catch((notifyError) => log.warn("approval notify failed", { error: String(notifyError) }));
  }
  return { ok: true, data: { id: request.id } };
}

export async function decideApprovalRequest(
  actor: SessionUser,
  input: { requestId: string; approve: boolean; note?: string },
): Promise<OpsResult<{ status: ApprovalRequestStatus }>> {
  if (!hasPermission(actor, "users:promote")) return { ok: false, code: "FORBIDDEN", message: "Role administration required." };
  const request = await db.adminApprovalRequest.findUnique({ where: { id: input.requestId }, include: { requester: { select: { id: true, email: true } } } });
  if (!request) return { ok: false, code: "NOT_FOUND", message: "Approval request not found." };
  if (request.status !== "PENDING") return { ok: false, code: "CONFLICT", message: "This request was already decided." };
  if (request.requesterId === actor.id) {
    await writeAudit({
      correlationId: await getRequestCorrelationId(),
      actorId: actor.id, actorEmail: actor.email,
      action: "admin.approval.selfDecisionDenied", targetType: "adminApprovalRequest", targetId: request.id,
    });
    return { ok: false, code: "FORBIDDEN", message: "You cannot approve your own request." };
  }
  const status: ApprovalRequestStatus = input.approve ? "APPROVED" : "REJECTED";
  await db.adminApprovalRequest.update({
    where: { id: request.id },
    data: { status, approverId: actor.id, decisionNote: input.note?.trim() || null, decidedAt: new Date() },
    select: { id: true },
  });
  await writeAudit({
    correlationId: await getRequestCorrelationId(),
    actorId: actor.id, actorEmail: actor.email,
    action: input.approve ? "admin.approval.approved" : "admin.approval.rejected",
    targetType: "adminApprovalRequest", targetId: request.id,
    metadata: { kind: request.kind, targetId: request.targetId, requesterId: request.requesterId },
    reason: input.note?.trim(),
  });
  // Execute the approved action.
  if (input.approve && request.kind === "GRANT_SUPER_ADMIN" && request.targetId) {
    await db.user.update({ where: { id: request.targetId }, data: { role: "SUPER_ADMIN" }, select: { id: true } });
    await writeAudit({
      correlationId: await getRequestCorrelationId(),
      actorId: actor.id, actorEmail: actor.email,
      action: "user.role_changed", targetType: "user", targetId: request.targetId,
      metadata: { to: "SUPER_ADMIN", via: request.id }, reason: "Approved request",
    });
    await createNotification({
      userId: request.targetId, type: "ANNOUNCEMENT",
      title: "Role updated", message: "Your account role was changed to Super Admin by an approved administrative action.",
      actionUrl: "/dashboard",
    }).catch(() => undefined);
  }
  return { ok: true, data: { status } };
}

export async function listApprovalRequests(actor: SessionUser, status?: ApprovalRequestStatus): Promise<OpsResult<{
  id: string; kind: string; status: ApprovalRequestStatus; requesterEmail: string; targetLabel: string | null; reason: string;
  createdAt: Date; decidedAt: Date | null; approverEmail: string | null; decisionNote: string | null;
}[]>> {
  if (!isAdmin(actor)) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  const requests = await db.adminApprovalRequest.findMany({
    where: status ? { status } : {},
    include: { requester: { select: { email: true } }, approver: { select: { email: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return {
    ok: true,
    data: requests.map((request) => ({
      id: request.id, kind: request.kind, status: request.status, requesterEmail: request.requester.email,
      targetLabel: request.targetLabel, reason: request.reason, createdAt: request.createdAt,
      decidedAt: request.decidedAt, approverEmail: request.approver?.email ?? null, decisionNote: request.decisionNote,
    })),
  };
}

// --- Content governance ------------------------------------------------------------

/** Review queue: courses submitted (IN_REVIEW) or with open review records. */
export async function listContentReviewQueue(actor: SessionUser): Promise<OpsResult<{
  courseId: string; courseTitle: string; slug: string; status: string; submittedAt: Date | null; lessons: number;
  openReviewId: string | null; reviewStatus: string | null; reviewerEmail: string | null;
}[]>> {
  if (!hasPermission(actor, "content:review")) return { ok: false, code: "FORBIDDEN", message: "Content review access required." };
  const courses = await db.course.findMany({
    where: { status: { in: ["DRAFT", "IN_REVIEW"] } },
    include: {
      _count: { select: { lessons: true } },
      contentReviews: { where: { status: { in: ["UNDER_REVIEW", "CHANGES_REQUESTED"] } }, include: { reviewer: { select: { email: true } } }, orderBy: { createdAt: "desc" }, take: 1 },
    },
    orderBy: { updatedAt: "asc" },
    take: 100,
  });
  return {
    ok: true,
    data: courses.map((course) => ({
      courseId: course.id, courseTitle: course.title, slug: course.slug, status: course.status,
      submittedAt: course.updatedAt, lessons: course._count.lessons,
      openReviewId: course.contentReviews[0]?.id ?? null,
      reviewStatus: course.contentReviews[0]?.status ?? null,
      reviewerEmail: course.contentReviews[0]?.reviewer?.email ?? null,
    })),
  };
}

export async function claimContentReview(actor: SessionUser, courseId: string): Promise<OpsResult<{ id: string }>> {
  if (!hasPermission(actor, "content:review")) return { ok: false, code: "FORBIDDEN", message: "Content review access required." };
  const course = await db.course.findUnique({ where: { id: courseId }, select: { id: true, status: true, title: true } });
  if (!course) return { ok: false, code: "NOT_FOUND", message: "Course not found." };
  if (course.status === "PUBLISHED" || course.status === "ARCHIVED") return { ok: false, code: "CONFLICT", message: "Published or archived courses are not in the review queue." };
  const existing = await db.contentReview.findFirst({ where: { courseId, status: { in: ["UNDER_REVIEW", "CHANGES_REQUESTED"] } }, select: { id: true, reviewerId: true } });
  if (existing?.reviewerId && existing.reviewerId !== actor.id) return { ok: false, code: "CONFLICT", message: "Another reviewer has claimed this course." };
  const review = existing
    ? await db.contentReview.update({ where: { id: existing.id }, data: { reviewerId: actor.id, status: "UNDER_REVIEW" }, select: { id: true } })
    : await db.contentReview.create({ data: { courseId, reviewerId: actor.id, status: "UNDER_REVIEW" }, select: { id: true } });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "content.review.claimed", targetType: "contentReview", targetId: review.id, metadata: { courseId, courseTitle: course.title } });
  return { ok: true, data: { id: review.id } };
}

/** Decision: approve → course PUBLISHED; changes_requested / reject stays unpublished. */
export async function decideContentReview(
  actor: SessionUser,
  input: { reviewId: string; decision: "approve" | "changes_requested" | "reject"; comments?: string },
): Promise<OpsResult<{ status: ContentReviewStatus; courseStatus?: string }>> {
  if (!hasPermission(actor, "content:review")) return { ok: false, code: "FORBIDDEN", message: "Content review access required." };
  const review = await db.contentReview.findUnique({ include: { course: { select: { id: true, title: true, status: true, createdById: true } } }, where: { id: input.reviewId } });
  if (!review) return { ok: false, code: "NOT_FOUND", message: "Review not found." };
  if (review.status === "APPROVED" || review.status === "REJECTED") return { ok: false, code: "CONFLICT", message: "This review was already decided." };
  if ((input.comments ?? "").trim().length < 5 && input.decision !== "approve") {
    return { ok: false, code: "VALIDATION", message: "Reviewer comments are required for change requests and rejections." };
  }
  const status: ContentReviewStatus = input.decision === "approve" ? "APPROVED" : input.decision === "changes_requested" ? "CHANGES_REQUESTED" : "REJECTED";
  let courseStatus: string | undefined;
  await db.$transaction(async (tx) => {
    await tx.contentReview.update({
      where: { id: review.id },
      data: { status, comments: input.comments?.trim() || null, decidedAt: new Date(), reviewerId: actor.id },
      select: { id: true },
    });
    if (status === "APPROVED" && review.course.status !== "ARCHIVED") {
      // An explicit approval is the publication decision, whatever reviewable
      // state the course was in (DRAFT or IN_REVIEW).
      await tx.course.update({ where: { id: review.course.id }, data: { status: "PUBLISHED" }, select: { id: true } });
      courseStatus = "PUBLISHED";
    }
    if (status === "CHANGES_REQUESTED" && review.course.status === "IN_REVIEW") {
      await tx.course.update({ where: { id: review.course.id }, data: { status: "DRAFT" }, select: { id: true } });
      courseStatus = "DRAFT";
    }
  });
  await writeAudit({
    correlationId: await getRequestCorrelationId(),
    actorId: actor.id, actorEmail: actor.email,
    action: `content.review.${input.decision}`, targetType: "contentReview", targetId: review.id,
    metadata: { courseId: review.course.id, courseTitle: review.course.title, courseStatus },
    reason: input.comments?.trim(),
  });
  if (review.course.createdById) {
    await createNotification({
      userId: review.course.createdById, type: "ANNOUNCEMENT",
      title: "Course review update",
      message: `“${review.course.title}” — ${input.decision.replaceAll("_", " ")}${input.comments ? `: ${input.comments.trim().slice(0, 200)}` : ""}.`,
      actionUrl: `/instructor/courses`,
    }).catch(() => undefined);
  }
  return { ok: true, data: { status, courseStatus } };
}

/** Publication & archive history for the governance pages (real records). */
export async function listContentHistory(actor: SessionUser, courseId?: string): Promise<OpsResult<{
  id: string; action: string; actorEmail: string | null; targetId: string | null; createdAt: Date; reason: string | null;
}[]>> {
  if (!hasMinimumRole(actor, "ADMIN")) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  const entries = await db.auditLog.findMany({
    where: {
      action: { in: ["content.review.approve", "content.review.reject", "content.review.changes_requested", "content.review.claimed", "course.status_changed", "course.published", "course.archived"] },
      ...(courseId ? { metadata: { path: ["courseId"], equals: courseId } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return {
    ok: true,
    data: entries.map((entry) => ({
      id: entry.id, action: entry.action, actorEmail: entry.actorEmail, targetId: entry.targetId,
      createdAt: entry.createdAt, reason: entry.reason,
    })),
  };
}

export type { Prisma };
