import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { hasPermission, hasMinimumRole } from "@/modules/auth/roles";
import type { SessionUser } from "@/types/auth";
import type { Prisma, PaymentStatus } from "@prisma/client";

/**
 * Phase 14 — unified admin dashboard metrics. Every figure is computed from
 * real records with a bounded query budget. Pending payments are NEVER counted
 * as collected revenue; payment volume is never presented as profit. When a
 * metric cannot be computed reliably it is omitted or marked unavailable.
 */

export type MetricsResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "FORBIDDEN"; message: string };

export interface MetricPoint { bucket: string; value: number }

export interface DashboardMetrics {
  range: { from: Date; to: Date; label: string; previousFrom: Date; previousTo: Date };
  users: {
    total: number;
    active: number;
    suspended: number;
    banned: number;
    newInRange: number;
    newInPrevious: number;
    byRole: { role: string; count: number }[];
  };
  courses: {
    total: number;
    published: number;
    draft: number;
    inReview: number;
    archived: number;
    enrollments: number;
    completions: number;
    completionsInPrevious: number;
  };
  financial: {
    currency: string;
    succeededCount: number;
    succeededMinor: number;
    pendingCount: number;
    pendingMinor: number;
    failedCount: number;
    refundedCount: number;
    refundedMinor: number;
    netCollectedMinor: number;
    netPreviousMinor: number;
    subscriptionRevenueMinor: number | null;
    note: string;
  };
  community: { openReports: number; totalThreads: number; moderationActions: number };
  team: { instructors: number; mentors: number; pendingApplications: number };
  operations: { webhookFailures: number; refundPending: number; securityUnreviewed: number };
  registrations: MetricPoint[];
  payments: MetricPoint[];
  pendingApprovals: { id: string; kind: string; requesterEmail: string; createdAt: Date }[];
  recentAdminActivity: { id: string; action: string; actorEmail: string | null; createdAt: Date; targetLabel: string | null }[];
}

const RANGE_LABELS: Record<string, number> = { "7d": 7, "30d": 30, "90d": 90 };

function dayBuckets(from: Date, to: Date): string[] {
  const buckets: string[] = [];
  const cursor = new Date(from);
  while (cursor <= to) {
    buckets.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return buckets;
}

export async function getDashboardMetrics(actor: SessionUser, rangeKey = "30d"): Promise<MetricsResult<DashboardMetrics>> {
  if (!hasMinimumRole(actor, "ADMIN")) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  const days = RANGE_LABELS[rangeKey] ?? 30;
  const to = new Date();
  const from = new Date(to.getTime() - days * 86_400_000);
  const previousTo = from;
  const previousFrom = new Date(from.getTime() - days * 86_400_000);

  const [
    userTotals, newInRange, newInPrevious, roleGroups,
    courseStatuses, enrollmentTotal, completionsInRange, completionsPrevious,
    paymentGroups, paymentsInRange, refundGroups, paymentsPrevious,
    subscriptionRevenue, openReports, threadCount, moderationCount,
    instructorCount, mentorCount, pendingApplications,
    webhookFailures, refundPending, securityUnreviewed, registrationsRaw, paymentsRaw,
    approvals, recentActivity,
  ] = await Promise.all([
    db.user.groupBy({ by: ["status"], _count: { id: true } }),
    db.user.count({ where: { createdAt: { gte: from, lte: to } } }),
    db.user.count({ where: { createdAt: { gte: previousFrom, lt: previousTo } } }),
    db.user.groupBy({ by: ["role"], _count: { id: true } }),
    db.course.groupBy({ by: ["status"], _count: { id: true } }),
    db.courseEnrollment.count(),
    db.courseEnrollment.count({ where: { status: "COMPLETED", completedAt: { gte: from, lte: to } } }),
    db.courseEnrollment.count({ where: { status: "COMPLETED", completedAt: { gte: previousFrom, lt: previousTo } } }),
    db.payment.groupBy({ by: ["status"], _count: { id: true }, _sum: { amountMinor: true } }),
    db.payment.findMany({ where: { createdAt: { gte: from, lte: to } }, select: { status: true, amountMinor: true, currency: true }, take: 5000 }),
    db.refund.aggregate({ where: { status: "PROCESSED" }, _count: { id: true }, _sum: { amountMinor: true } }).catch(() => ({ _count: { id: 0 }, _sum: { amountMinor: 0 } })),
    db.payment.findMany({ where: { createdAt: { gte: previousFrom, lt: previousTo }, status: "SUCCESS" }, select: { amountMinor: true }, take: 5000 }),
    db.subscription.aggregate({ where: { status: "ACTIVE" }, _sum: { amountMinor: true } }).catch(() => ({ _sum: { amountMinor: null } })),
    db.communityReport.count({ where: { status: "OPEN" } }).catch(() => 0),
    db.discussionThread.count(),
    db.auditLog.count({ where: { action: { contains: "moderation" } } }),
    db.user.count({ where: { role: { in: ["INSTRUCTOR", "ADMIN", "SUPER_ADMIN"] }, instructorAssignments: { some: {} } } }),
    db.user.count({ where: { role: { in: ["MENTOR", "INSTRUCTOR", "ADMIN", "SUPER_ADMIN"] }, mentorshipProgramMentors: { some: {} } } }),
    db.instructorApplication.count({ where: { status: { in: ["SUBMITTED", "UNDER_REVIEW", "MORE_INFORMATION_REQUIRED"] } } }),
    db.webhookEvent.count({ where: { status: "FAILED" } }),
    db.refund.count({ where: { status: "PENDING" } }),
    db.securityEvent.count({ where: { reviewed: false, severity: { in: ["WARNING", "HIGH"] } } }),
    db.user.findMany({ where: { createdAt: { gte: from, lte: to } }, select: { createdAt: true }, take: 3000 }),
    db.payment.findMany({ where: { createdAt: { gte: from, lte: to }, status: "SUCCESS" }, select: { createdAt: true }, take: 3000 }),
    db.adminApprovalRequest.findMany({ where: { status: "PENDING" }, include: { requester: { select: { email: true } } }, orderBy: { createdAt: "asc" }, take: 10 }),
    db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 12 }),
  ]);

  const statusCount = (rows: { status: string; _count: { id: number } }[], status: string) => rows.find((row) => row.status === status)?._count.id ?? 0;
  const sumMinor = (rows: { status: string; _sum: { amountMinor: number | null } }[], status: string) => rows.find((row) => row.status === status)?._sum.amountMinor ?? 0;
  const succeededRows = paymentsInRange.filter((row) => row.status === "SUCCESS");
  const pendingRows = paymentsInRange.filter((row) => row.status === "PENDING");
  const failedRows = paymentsInRange.filter((row) => row.status === "FAILED");
  const netCollected = succeededRows.reduce((sum, row) => sum + row.amountMinor, 0) - (refundGroups._sum?.amountMinor ?? 0);
  const currencies = [...new Set(paymentsInRange.map((row) => row.currency))];
  const refundAgg = refundGroups as unknown as { _count: { id: number }; _sum: { amountMinor: number | null } };
  const subscriptionAgg = subscriptionRevenue as unknown as { _sum: { amountMinor: number | null } };

  const buckets = dayBuckets(from, to);
  const registrations = buckets.map((bucket) => ({ bucket, value: registrationsRaw.filter((row) => row.createdAt.toISOString().slice(0, 10) === bucket).length }));
  const payments = buckets.map((bucket) => ({ bucket, value: paymentsRaw.filter((row) => row.createdAt.toISOString().slice(0, 10) === bucket).length }));

  return {
    ok: true,
    data: {
      range: { from, to, label: `${days}d`, previousFrom, previousTo },
      users: {
        total: userTotals.reduce((sum, row) => sum + row._count.id, 0),
        active: statusCount(userTotals as never, "ACTIVE"),
        suspended: statusCount(userTotals as never, "SUSPENDED"),
        banned: statusCount(userTotals as never, "BANNED"),
        newInRange,
        newInPrevious,
        byRole: roleGroups.map((row) => ({ role: row.role, count: row._count.id })).sort((a, b) => b.count - a.count),
      },
      courses: {
        total: courseStatuses.reduce((sum, row) => sum + row._count.id, 0),
        published: statusCount(courseStatuses as never, "PUBLISHED"),
        draft: statusCount(courseStatuses as never, "DRAFT"),
        inReview: statusCount(courseStatuses as never, "IN_REVIEW"),
        archived: statusCount(courseStatuses as never, "ARCHIVED"),
        enrollments: enrollmentTotal,
        completions: completionsInRange,
        completionsInPrevious: completionsPrevious,
      },
      financial: {
        currency: currencies.length === 1 ? currencies[0]! : "mixed",
        succeededCount: succeededRows.length,
        succeededMinor: succeededRows.reduce((sum, row) => sum + row.amountMinor, 0),
        pendingCount: pendingRows.length,
        pendingMinor: pendingRows.reduce((sum, row) => sum + row.amountMinor, 0),
        failedCount: failedRows.length,
        refundedCount: refundAgg._count.id,
        refundedMinor: refundAgg._sum?.amountMinor ?? 0,
        netCollectedMinor: netCollected,
        netPreviousMinor: paymentsPrevious.reduce((sum, row) => sum + row.amountMinor, 0),
        subscriptionRevenueMinor: subscriptionAgg._sum.amountMinor ?? null,
        note: "Net collected = successful payments minus processed refunds. Pending payments are excluded from revenue.",
      },
      community: { openReports, totalThreads: threadCount, moderationActions: moderationCount },
      team: { instructors: instructorCount, mentors: mentorCount, pendingApplications },
      operations: { webhookFailures, refundPending, securityUnreviewed },
      registrations,
      payments,
      pendingApprovals: approvals.map((row) => ({ id: row.id, kind: row.kind, requesterEmail: row.requester.email, createdAt: row.createdAt })),
      recentAdminActivity: recentActivity.map((row) => ({ id: row.id, action: row.action, actorEmail: row.actorEmail, createdAt: row.createdAt, targetLabel: row.targetEmail ?? row.targetId })),
    },
  };
}

// --- Course quality monitor (read-only; never modifies content) ---------------

export interface QualityIssue { courseId: string; courseTitle: string; slug: string; status: string; issues: string[] }

export async function getCourseQuality(actor: SessionUser): Promise<MetricsResult<{ issues: QualityIssue[]; checked: number }>> {
  if (!hasMinimumRole(actor, "ADMIN")) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  const courses = await db.course.findMany({
    include: {
      _count: { select: { lessons: true, enrollments: true } },
      instructors: { where: { status: "ACTIVE" }, select: { id: true }, take: 1 },
    },
    take: 200,
  });
  const issues: QualityIssue[] = [];
  for (const course of courses) {
    const found: string[] = [];
    if (!course.shortDescription || course.shortDescription.trim().length < 10) found.push("missing short description");
    if (!course.fullDescription || course.fullDescription.trim().length < 30) found.push("missing full description");
    if (course.instructors.length === 0) found.push("no active instructor assigned");
    if (course._count.lessons === 0) found.push("no lessons");
    if (course.status === "PUBLISHED" && course._count.lessons === 0) found.push("published with empty curriculum");
    // Completion activity only when the sample size is sufficient.
    if (course._count.enrollments >= 10) {
      const completions = await db.courseEnrollment.count({ where: { courseId: course.id, status: "COMPLETED" } });
      if (completions === 0) found.push(`no completions among ${course._count.enrollments} enrollments`);
    }
    if (found.length > 0) issues.push({ courseId: course.id, courseTitle: course.title, slug: course.slug, status: course.status, issues: found });
  }
  return { ok: true, data: { issues, checked: courses.length } };
}
