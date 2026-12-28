import "server-only";
import { db } from "@/lib/db";
import { hasMinimumRole } from "@/modules/auth/roles";
import type { SessionUser } from "@/types/auth";
import type { AnalyticsRange } from "./filters";
import {
  fillDailyPoints,
  countActiveLearners,
  countRetainedLearners,
  dailyCounts,
  type MetricPoint,
} from "./queries";

export type MetricsResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "FORBIDDEN"; message: string };

export type { MetricPoint } from "./queries";

export interface AnalyticsOverview {
  range: AnalyticsRange;
  definitions: { label: string; definition: string }[];
  users: {
    totalRegistered: number;
    activeAccounts: number;
    suspendedAccounts: number;
    newInRange: number;
    newInPrevious: number;
    activeLearnersInRange: number;
    activeLearnersInPrevious: number;
    retainedLearners: number;
    retentionPercent: number | null;
  };
  learning: {
    publishedCourses: number;
    totalEnrollments: number;
    enrollmentsInRange: number;
    completedCoursesInRange: number;
    completedCoursesInPrevious: number;
    completionRatePercent: number | null;
  };
  memberships: {
    activeMemberships: number;
    newSubscriptionsInRange: number;
  };
  revenue: {
    currency: string;
    verifiedGrossMinor: number;
    verifiedGrossCount: number;
    refundedMinor: number;
    refundCount: number;
    netCollectedMinor: number;
    pendingMinor: number;
    pendingCount: number;
    failedCount: number;
    note: string;
  };
  registrations: MetricPoint[];
  enrollments: MetricPoint[];
  recentActivity: { id: string; action: string; actorEmail: string | null; createdAt: Date; targetLabel: string | null }[];
}

export async function getAnalyticsOverview(actor: SessionUser, range: AnalyticsRange): Promise<MetricsResult<AnalyticsOverview>> {
  if (!hasMinimumRole(actor, "ADMIN")) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  const { from, to, previousFrom, previousTo } = range;

  const [
    userTotals,
    newInRange,
    newInPrevious,
    publishedCourses,
    totalEnrollments,
    enrollmentsInRange,
    completedInRange,
    completedInPrevious,
    completedEnrollmentsAllTime,
    activeMemberships,
    newSubscriptionsInRange,
    grossAgg,
    grossByCurrency,
    refundsInRange,
    pendingPayments,
    failedInRange,
    regBuckets,
    enrollmentBuckets,
    activeLearnersInRange,
    activeLearnersInPrevious,
    retainedLearners,
    recentActivity,
  ] = await Promise.all([
    db.user.groupBy({ by: ["status"], _count: { id: true } }),
    db.user.count({ where: { createdAt: { gte: from, lte: to } } }),
    db.user.count({ where: { createdAt: { gte: previousFrom, lte: previousTo } } }),
    db.course.count({ where: { status: "PUBLISHED" } }),
    db.courseEnrollment.count(),
    db.courseEnrollment.count({ where: { enrolledAt: { gte: from, lte: to } } }),
    db.courseEnrollment.count({ where: { status: "COMPLETED", completedAt: { gte: from, lte: to } } }),
    db.courseEnrollment.count({ where: { status: "COMPLETED", completedAt: { gte: previousFrom, lte: previousTo } } }),
    db.courseEnrollment.count({ where: { status: "COMPLETED" } }),
    db.subscription.count({ where: { status: "ACTIVE" } }),
    db.subscription.count({ where: { createdAt: { gte: from, lte: to } } }),
    db.payment.aggregate({
      where: { createdAt: { gte: from, lte: to }, status: { in: ["SUCCESS", "PARTIALLY_REFUNDED"] } },
      _sum: { amountPaidMinor: true, amountMinor: true },
      _count: { id: true },
    }),
    db.payment.groupBy({
      by: ["currency"],
      where: { createdAt: { gte: from, lte: to }, status: { in: ["SUCCESS", "PARTIALLY_REFUNDED"] } },
      _count: { id: true },
    }),
    db.refund.aggregate({
      where: { status: "PROCESSED", createdAt: { gte: from, lte: to } },
      _sum: { amountMinor: true },
      _count: { id: true },
    }).catch(() => ({ _sum: { amountMinor: 0 }, _count: { id: 0 } })),
    db.payment.aggregate({
      where: { createdAt: { gte: from, lte: to }, status: "PENDING" },
      _sum: { amountMinor: true },
      _count: { id: true },
    }),
    db.payment.count({ where: { createdAt: { gte: from, lte: to }, status: "FAILED" } }),
    dailyCounts("users", from, to),
    dailyCounts("course_enrollments", from, to),
    countActiveLearners(from, to),
    countActiveLearners(previousFrom, previousTo),
    countRetainedLearners(previousFrom, previousTo, from, to),
    db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 10, select: { id: true, action: true, actorEmail: true, createdAt: true, targetEmail: true, targetId: true } }),
  ]);

  const statusCount = (status: string) => userTotals.find((row) => row.status === status)?._count.id ?? 0;
  const totalRegistered = userTotals.reduce((sum, row) => sum + row._count.id, 0);
  // amountPaidMinor is the verified paid amount when present; fall back to amountMinor.
  const verifiedGrossMinor = (grossAgg._sum.amountPaidMinor ?? grossAgg._sum.amountMinor ?? 0) as number;
  const refundedMinor = (refundsInRange._sum.amountMinor ?? 0) as number;
  const currencies = grossByCurrency.map((row) => row.currency);
  const currency = currencies.length === 1 ? currencies[0]! : currencies.length === 0 ? "NGN" : "mixed";

  return {
    ok: true,
    data: {
      range,
      definitions: [
        { label: "Active learner", definition: "A user with at least one recorded learning activity in the selected period (study session, lesson progress view/completion, or student activity event)." },
        { label: "Retention", definition: "Distinct users active in the previous equal-length period who were also active in the selected period, divided by previous-period active learners. Null when there were no previous active learners." },
        { label: "Completion rate", definition: "Completed enrollments divided by all enrollments (all time), shown as a percentage. Course-level rates are shown on Course performance." },
        { label: "Verified gross", definition: "Sum of paid amount for payments with status SUCCESS or PARTIALLY_REFUNDED created in the selected period. Pending/failed payments are excluded." },
        { label: "Net collected", definition: "Verified gross minus processed refunds in the selected period. This is not profit." },
        { label: "Active membership", definition: "Subscription records with status ACTIVE at query time." },
      ],
      users: {
        totalRegistered,
        activeAccounts: statusCount("ACTIVE"),
        suspendedAccounts: statusCount("SUSPENDED") + statusCount("BANNED"),
        newInRange,
        newInPrevious,
        activeLearnersInRange,
        activeLearnersInPrevious,
        retainedLearners,
        retentionPercent: activeLearnersInPrevious === 0 ? null : Math.round((retainedLearners / activeLearnersInPrevious) * 100),
      },
      learning: {
        publishedCourses,
        totalEnrollments,
        enrollmentsInRange,
        completedCoursesInRange: completedInRange,
        completedCoursesInPrevious: completedInPrevious,
        completionRatePercent: totalEnrollments === 0 ? null : Math.round((completedEnrollmentsAllTime / totalEnrollments) * 100),
      },
      memberships: { activeMemberships, newSubscriptionsInRange },
      revenue: {
        currency,
        verifiedGrossMinor,
        verifiedGrossCount: grossAgg._count.id,
        refundedMinor,
        refundCount: refundsInRange._count.id,
        netCollectedMinor: verifiedGrossMinor - refundedMinor,
        pendingMinor: (pendingPayments._sum.amountMinor ?? 0) as number,
        pendingCount: pendingPayments._count.id,
        failedCount: failedInRange,
        note: "Verified gross includes SUCCESS and PARTIALLY_REFUNDED payments. Pending/failed payments are excluded from revenue. Net collected = verified gross minus processed refunds in the selected period (not profit).",
      },
      registrations: fillDailyPoints(from, to, regBuckets),
      enrollments: fillDailyPoints(from, to, enrollmentBuckets),
      recentActivity: recentActivity.map((row) => ({ id: row.id, action: row.action, actorEmail: row.actorEmail, createdAt: row.createdAt, targetLabel: row.targetEmail ?? row.targetId })),
    },
  };
}
