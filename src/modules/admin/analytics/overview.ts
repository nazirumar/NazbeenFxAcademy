import "server-only";
import { db } from "@/lib/db";
import { hasMinimumRole } from "@/modules/auth/roles";
import type { SessionUser } from "@/types/auth";
import type { AnalyticsRange } from "./filters";

export type MetricsResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "FORBIDDEN"; message: string };

export interface MetricPoint { bucket: string; value: number }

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

function dayBuckets(from: Date, to: Date): string[] {
  const buckets: string[] = [];
  const cursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  const end = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()));
  while (cursor <= end) {
    buckets.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return buckets;
}

async function dailyCounts(
  table: "users" | "course_enrollments",
  dateColumn: "createdAt" | "enrolledAt",
  from: Date,
  to: Date,
): Promise<Map<string, number>> {
  const allowed = {
    users: { table: "users", col: "createdAt" },
    course_enrollments: { table: "course_enrollments", col: "enrolledAt" },
  } as const;
  const cfg = allowed[table];
  const col = dateColumn === cfg.col ? cfg.col : cfg.col;
  const rows = await db.$queryRawUnsafe<Array<{ day: Date; count: bigint | number }>>(
    `SELECT DATE_TRUNC('day', "${col}")::date AS day, COUNT(*)::bigint AS count
     FROM "${cfg.table}"
     WHERE "${col}" >= $1 AND "${col}" <= $2
     GROUP BY 1 ORDER BY 1`,
    from,
    to,
  );
  const map = new Map<string, number>();
  for (const row of rows) map.set(new Date(row.day).toISOString().slice(0, 10), Number(row.count));
  return map;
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
    dailyCounts("users", "createdAt", from, to),
    dailyCounts("course_enrollments", "enrolledAt", from, to),
    db.$queryRawUnsafe<Array<{ count: bigint | number }>>(
      `SELECT COUNT(DISTINCT user_id)::bigint AS count FROM (
         SELECT "userId" AS user_id FROM "student_activities" WHERE "createdAt" >= $1 AND "createdAt" <= $2
         UNION
         SELECT "userId" AS user_id FROM "study_sessions" WHERE "startedAt" >= $1 AND "startedAt" <= $2
         UNION
         SELECT "userId" AS user_id FROM "lesson_progress" WHERE "lastViewedAt" >= $1 AND "lastViewedAt" <= $2
       ) t`,
      from, to,
    ),
    db.$queryRawUnsafe<Array<{ count: bigint | number }>>(
      `SELECT COUNT(DISTINCT user_id)::bigint AS count FROM (
         SELECT "userId" AS user_id FROM "student_activities" WHERE "createdAt" >= $1 AND "createdAt" <= $2
         UNION
         SELECT "userId" AS user_id FROM "study_sessions" WHERE "startedAt" >= $1 AND "startedAt" <= $2
         UNION
         SELECT "userId" AS user_id FROM "lesson_progress" WHERE "lastViewedAt" >= $1 AND "lastViewedAt" <= $2
       ) t`,
      previousFrom, previousTo,
    ),
    db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 10, select: { id: true, action: true, actorEmail: true, createdAt: true, targetEmail: true, targetId: true } }),
  ]);

  const statusCount = (status: string) => userTotals.find((row) => row.status === status)?._count.id ?? 0;
  const totalRegistered = userTotals.reduce((sum, row) => sum + row._count.id, 0);
  // amountPaidMinor is the verified paid amount when present; fall back to amountMinor.
  const verifiedGrossMinor = (grossAgg._sum.amountPaidMinor ?? grossAgg._sum.amountMinor ?? 0) as number;
  const refundedMinor = (refundsInRange._sum.amountMinor ?? 0) as number;
  const currencies = grossByCurrency.map((row) => row.currency);
  const currency = currencies.length === 1 ? currencies[0]! : currencies.length === 0 ? "NGN" : "mixed";
  const buckets = dayBuckets(from, to);

  return {
    ok: true,
    data: {
      range,
      definitions: [
        { label: "Active learner", definition: "A user with at least one recorded learning activity in the selected period (study session, lesson progress view/completion, or student activity event)." },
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
        activeLearnersInRange: Number(activeLearnersInRange[0]?.count ?? 0),
        activeLearnersInPrevious: Number(activeLearnersInPrevious[0]?.count ?? 0),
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
      registrations: buckets.map((bucket) => ({ bucket, value: regBuckets.get(bucket) ?? 0 })),
      enrollments: buckets.map((bucket) => ({ bucket, value: enrollmentBuckets.get(bucket) ?? 0 })),
      recentActivity: recentActivity.map((row) => ({ id: row.id, action: row.action, actorEmail: row.actorEmail, createdAt: row.createdAt, targetLabel: row.targetEmail ?? row.targetId })),
    },
  };
}
