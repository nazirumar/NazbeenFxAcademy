import "server-only";
import { db } from "@/lib/db";
import { hasMinimumRole } from "@/modules/auth/roles";
import type { SessionUser } from "@/types/auth";
import type { AnalyticsRange } from "./filters";
import { fillDailyPoints, toMap, type MetricPoint } from "./queries";
import type { MetricsResult } from "./overview";

export interface RevenueBreakdownRow {
  key: string;
  label: string;
  kind: "one_time" | "recurring" | "unattributed";
  currency: string;
  verifiedCount: number;
  verifiedGrossMinor: number;
  discountMinor: number;
  refundedMinor: number;
}

export interface RevenueAnalytics {
  range: AnalyticsRange;
  currency: string;
  definitions: { label: string; definition: string }[];
  totals: {
    verifiedGrossMinor: number;
    verifiedCount: number;
    oneTimeGrossMinor: number;
    oneTimeCount: number;
    recurringGrossMinor: number;
    recurringCount: number;
    unattributedGrossMinor: number;
    unattributedCount: number;
    refundedMinor: number;
    refundCount: number;
    netCollectedMinor: number;
    pendingMinor: number;
    pendingCount: number;
    failedCount: number;
    abandonedCount: number;
    couponDiscountMinor: number;
  };
  dailyGross: MetricPoint[];
  dailyRefunds: MetricPoint[];
  dailyNet: MetricPoint[];
  byPlan: RevenueBreakdownRow[];
  note: string;
}

export async function getRevenueAnalytics(
  actor: SessionUser,
  range: AnalyticsRange,
): Promise<MetricsResult<RevenueAnalytics>> {
  if (!hasMinimumRole(actor, "ADMIN")) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  const { from, to } = range;

  const [
    dailyVerifiedRows,
    dailyRefundRows,
    verifiedAgg,
    verifiedByCurrency,
    verifiedByPlan,
    refundAgg,
    refundsByPlan,
    pendingAgg,
    failedCount,
    abandonedCount,
    plans,
  ] = await Promise.all([
    db.$queryRawUnsafe<Array<{ day: Date; value: bigint | number }>>(
      `SELECT DATE_TRUNC('day', "createdAt")::date AS day,
              SUM(COALESCE("amountPaidMinor", "amountMinor"))::bigint AS value
       FROM "payments"
       WHERE "createdAt" >= $1 AND "createdAt" <= $2
         AND "status" IN ('SUCCESS', 'PARTIALLY_REFUNDED')
       GROUP BY 1 ORDER BY 1`,
      from,
      to,
    ),
    db.$queryRawUnsafe<Array<{ day: Date; value: bigint | number }>>(
      `SELECT DATE_TRUNC('day', "createdAt")::date AS day,
              SUM("amountMinor")::bigint AS value
       FROM "refunds"
       WHERE "createdAt" >= $1 AND "createdAt" <= $2 AND "status" = 'PROCESSED'
       GROUP BY 1 ORDER BY 1`,
      from,
      to,
    ),
    db.payment.aggregate({
      where: { createdAt: { gte: from, lte: to }, status: { in: ["SUCCESS", "PARTIALLY_REFUNDED"] } },
      _sum: { amountPaidMinor: true, amountMinor: true, discountMinor: true },
      _count: { id: true },
    }),
    db.payment.groupBy({
      by: ["currency"],
      where: { createdAt: { gte: from, lte: to }, status: { in: ["SUCCESS", "PARTIALLY_REFUNDED"] } },
      _count: { id: true },
    }),
    db.payment.groupBy({
      by: ["planId"],
      where: { createdAt: { gte: from, lte: to }, status: { in: ["SUCCESS", "PARTIALLY_REFUNDED"] } },
      _sum: { amountPaidMinor: true, amountMinor: true, discountMinor: true },
      _count: { id: true },
    }),
    db.refund.aggregate({
      where: { createdAt: { gte: from, lte: to }, status: "PROCESSED" },
      _sum: { amountMinor: true },
      _count: { id: true },
    }),
    // DB-side refund attribution to the original payment's plan — no row cap.
    db.$queryRawUnsafe<Array<{ planId: string | null; value: bigint | number }>>(
      `SELECT p."planId" AS "planId", SUM(r."amountMinor")::bigint AS value
       FROM "refunds" r
       JOIN "payments" p ON p.id = r."paymentId"
       WHERE r."createdAt" >= $1 AND r."createdAt" <= $2 AND r."status" = 'PROCESSED'
       GROUP BY p."planId"`,
      from,
      to,
    ),
    db.payment.aggregate({
      where: { createdAt: { gte: from, lte: to }, status: "PENDING" },
      _sum: { amountMinor: true },
      _count: { id: true },
    }),
    db.payment.count({ where: { createdAt: { gte: from, lte: to }, status: "FAILED" } }),
    db.payment.count({ where: { createdAt: { gte: from, lte: to }, status: "ABANDONED" } }),
    db.membershipPlan.findMany({
      select: { id: true, name: true, slug: true, interval: true, currency: true },
      orderBy: { name: "asc" },
      take: 200,
    }),
  ]);

  const planById = new Map(plans.map((p) => [p.id, p]));
  const byPlanKey = new Map<string, RevenueBreakdownRow>();
  let oneTimeGrossMinor = 0;
  let oneTimeCount = 0;
  let recurringGrossMinor = 0;
  let recurringCount = 0;
  let unattributedGrossMinor = 0;
  let unattributedCount = 0;

  for (const row of verifiedByPlan) {
    const gross = (row._sum.amountPaidMinor ?? row._sum.amountMinor ?? 0) as number;
    const plan = row.planId ? planById.get(row.planId) : undefined;
    const kind: RevenueBreakdownRow["kind"] = !plan ? "unattributed" : plan.interval === "ONE_TIME" ? "one_time" : "recurring";
    if (kind === "one_time") { oneTimeGrossMinor += gross; oneTimeCount += row._count.id; }
    else if (kind === "recurring") { recurringGrossMinor += gross; recurringCount += row._count.id; }
    else { unattributedGrossMinor += gross; unattributedCount += row._count.id; }
    const key = row.planId ?? "unattributed";
    byPlanKey.set(key, {
      key,
      label: plan?.name ?? "Unattributed payment",
      kind,
      currency: plan?.currency ?? "mixed",
      verifiedCount: row._count.id,
      verifiedGrossMinor: gross,
      discountMinor: (row._sum.discountMinor ?? 0) as number,
      refundedMinor: 0,
    });
  }

  // Attribute processed refunds to the original payment's plan for net-by-plan.
  // Refunds of payments made in an earlier period get a refund-only row.
  for (const refund of refundsByPlan) {
    const key = refund.planId ?? "unattributed";
    const value = Number(refund.value);
    const target = byPlanKey.get(key);
    if (target) {
      target.refundedMinor += value;
      continue;
    }
    const plan = refund.planId ? planById.get(refund.planId) : undefined;
    byPlanKey.set(key, {
      key,
      label: plan?.name ?? "Unattributed payment",
      kind: !plan ? "unattributed" : plan.interval === "ONE_TIME" ? "one_time" : "recurring",
      currency: plan?.currency ?? "mixed",
      verifiedCount: 0,
      verifiedGrossMinor: 0,
      discountMinor: 0,
      refundedMinor: value,
    });
  }

  const currencies = verifiedByCurrency.map((row) => row.currency);
  const currency = currencies.length === 1 ? currencies[0]! : currencies.length === 0 ? "NGN" : "mixed";
  const verifiedGrossMinor = (verifiedAgg._sum.amountPaidMinor ?? verifiedAgg._sum.amountMinor ?? 0) as number;
  const refundedMinor = (refundAgg._sum.amountMinor ?? 0) as number;
  const grossMap = toMap(dailyVerifiedRows);
  const refundsMap = toMap(dailyRefundRows);

  return {
    ok: true,
    data: {
      range,
      currency,
      definitions: revenueDefinitions,
      totals: {
        verifiedGrossMinor,
        verifiedCount: verifiedAgg._count.id,
        oneTimeGrossMinor,
        oneTimeCount,
        recurringGrossMinor,
        recurringCount,
        unattributedGrossMinor,
        unattributedCount,
        refundedMinor,
        refundCount: refundAgg._count.id,
        netCollectedMinor: verifiedGrossMinor - refundedMinor,
        pendingMinor: (pendingAgg._sum.amountMinor ?? 0) as number,
        pendingCount: pendingAgg._count.id,
        failedCount,
        abandonedCount,
        couponDiscountMinor: (verifiedAgg._sum.discountMinor ?? 0) as number,
      },
      dailyGross: fillDailyPoints(from, to, grossMap),
      dailyRefunds: fillDailyPoints(from, to, refundsMap),
      dailyNet: fillDailyPoints(from, to, new Map(fillDailyPoints(from, to, grossMap).map((point) => [point.bucket, point.value - (refundsMap.get(point.bucket) ?? 0)]))),
      byPlan: [...byPlanKey.values()].sort((a, b) => b.verifiedGrossMinor - a.verifiedGrossMinor),
      note: "Verified gross counts only SUCCESS and PARTIALLY_REFUNDED payments using amountPaidMinor when present. Pending, failed and abandoned payments are never revenue. Net collected subtracts PROCESSED refunds occurring in the selected period; refunds of payments made in an earlier period can make net negative. Active subscription value is not treated as collected revenue and no MRR is estimated.",
    },
  };
}

export const revenueDefinitions = [
  { label: "Verified gross", definition: "Sum of amountPaidMinor (fallback amountMinor) for payments with status SUCCESS or PARTIALLY_REFUNDED created in the period." },
  { label: "One-time vs recurring", definition: "Classified by the linked MembershipPlan.interval (ONE_TIME vs MONTHLY/QUARTERLY/YEARLY). Payments without a plan are shown separately as unattributed." },
  { label: "Net collected", definition: "Verified gross in the period minus PROCESSED refunds in the period. Not profit; no provider fees or taxes are deducted." },
  { label: "Pending / failed / abandoned", definition: "Excluded from all revenue figures and reported only as operational counts/amounts." },
  { label: "Subscription value", definition: "Intentionally not reported as revenue. Active/recurring subscriptions represent future obligations, not collected cash." },
];
