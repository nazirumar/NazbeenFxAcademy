import "server-only";
import { db } from "@/lib/db";
import { hasMinimumRole } from "@/modules/auth/roles";
import type { SessionUser } from "@/types/auth";
import type { AnalyticsRange } from "./filters";
import type { MetricsResult } from "./overview";

export interface MembershipPlanRow {
  key: string;
  label: string;
  kind: "one_time" | "recurring" | "unattributed";
  currency: string;
  activeSubscriptions: number;
  newSubscriptions: number;
  renewals: number;
  cancellations: number;
  expirations: number;
}

export interface MembershipAnalytics {
  range: AnalyticsRange;
  definitions: { label: string; definition: string }[];
  totals: {
    activeSubscriptions: number;
    newSubscriptions: number;
    renewals: number;
    cancellationsInRange: number;
    expirationsInRange: number;
    failedPayments: number;
  };
  statusBreakdown: Array<{ status: string; count: number }>;
  byPlan: MembershipPlanRow[];
  note: string;
}

interface PlanLifecycleRow {
  planId: string | null;
  newSubscriptions: bigint | number;
  renewals: bigint | number;
}

interface EndEventRow {
  planId: string | null;
  cancellations: bigint | number;
  expirations: bigint | number;
}

export async function getMembershipAnalytics(
  actor: SessionUser,
  range: AnalyticsRange,
): Promise<MetricsResult<MembershipAnalytics>> {
  if (!hasMinimumRole(actor, "ADMIN")) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  const { from, to } = range;

  const [plans, statusBreakdown, activeByPlan, lifecycleRows, endRows, activeCount, failedPayments] = await Promise.all([
    db.membershipPlan.findMany({
      select: { id: true, name: true, interval: true, currency: true },
      orderBy: { name: "asc" },
      take: 200,
    }),
    db.subscription.groupBy({
      by: ["status"],
      where: { createdAt: { gte: from, lte: to } },
      _count: { id: true },
    }),
    db.subscription.groupBy({
      by: ["planId"],
      where: { status: "ACTIVE" },
      _count: { id: true },
    }),
    // New vs renewal is derived from recorded subscription history, not estimated.
    db.$queryRawUnsafe<PlanLifecycleRow[]>(
      `WITH cohort AS (
         SELECT s."planId", s."userId", s."createdAt",
                EXISTS (
                  SELECT 1 FROM "subscriptions" prev
                  WHERE prev."userId" = s."userId" AND prev."createdAt" < s."createdAt"
                ) AS is_renewal
         FROM "subscriptions" s
         WHERE s."createdAt" >= $1 AND s."createdAt" <= $2
       )
       SELECT "planId",
              COUNT(*)::bigint AS "newSubscriptions",
              COUNT(*) FILTER (WHERE is_renewal)::bigint AS renewals
       FROM cohort GROUP BY "planId"`,
      from,
      to,
    ),
    // Cancellations/expirations by recorded timestamp, regardless of creation date.
    db.$queryRawUnsafe<EndEventRow[]>(
      `SELECT "planId",
              COUNT(*) FILTER (WHERE "cancelledAt" >= $1 AND "cancelledAt" <= $2)::bigint AS cancellations,
              COUNT(*) FILTER (WHERE "expiredAt" >= $1 AND "expiredAt" <= $2)::bigint AS expirations
       FROM "subscriptions" GROUP BY "planId"`,
      from,
      to,
    ),
    db.subscription.count({ where: { status: "ACTIVE" } }),
    db.payment.count({ where: { createdAt: { gte: from, lte: to }, status: "FAILED" } }),
  ]);

  const planById = new Map(plans.map((p) => [p.id, p]));
  const byKey = new Map<string, MembershipPlanRow>();
  const rowFor = (planId: string | null): MembershipPlanRow => {
    const key = planId ?? "unattributed";
    let row = byKey.get(key);
    if (!row) {
      const plan = planId ? planById.get(planId) : undefined;
      row = {
        key,
        label: plan?.name ?? "Unattributed subscription",
        kind: !plan ? "unattributed" : plan.interval === "ONE_TIME" ? "one_time" : "recurring",
        currency: plan?.currency ?? "mixed",
        activeSubscriptions: 0,
        newSubscriptions: 0,
        renewals: 0,
        cancellations: 0,
        expirations: 0,
      };
      byKey.set(key, row);
    }
    return row;
  };

  for (const row of activeByPlan) rowFor(row.planId).activeSubscriptions += row._count.id;
  let newSubscriptions = 0;
  let renewals = 0;
  for (const row of lifecycleRows) {
    const count = Number(row.newSubscriptions);
    const renewalCount = Number(row.renewals);
    const target = rowFor(row.planId);
    target.newSubscriptions += count;
    target.renewals += renewalCount;
    newSubscriptions += count;
    renewals += renewalCount;
  }
  let cancellationsInRange = 0;
  let expirationsInRange = 0;
  for (const row of endRows) {
    const cancelled = Number(row.cancellations);
    const expired = Number(row.expirations);
    const target = rowFor(row.planId);
    target.cancellations += cancelled;
    target.expirations += expired;
    cancellationsInRange += cancelled;
    expirationsInRange += expired;
  }

  return {
    ok: true,
    data: {
      range,
      definitions: membershipDefinitions,
      totals: {
        activeSubscriptions: activeCount,
        newSubscriptions,
        renewals,
        cancellationsInRange,
        expirationsInRange,
        failedPayments,
      },
      statusBreakdown: statusBreakdown.map((row) => ({ status: row.status, count: row._count.id })).sort((a, b) => b.count - a.count),
      byPlan: [...byKey.values()].sort((a, b) => b.activeSubscriptions - a.activeSubscriptions || b.newSubscriptions - a.newSubscriptions),
      note: "Subscription records describe access and billing obligations, not collected revenue. No MRR or lifetime value is estimated.",
    },
  };
}

export const membershipDefinitions = [
  { label: "Active subscriptions", definition: "Subscription records with status ACTIVE at query time (snapshot, not revenue)." },
  { label: "New subscriptions / renewals", definition: "Subscription records created in the selected period. Renewal = the user already had an earlier subscription record; new = no earlier subscription record exists. Derived from recorded history, not estimated." },
  { label: "Status breakdown", definition: "Statuses of subscription records created in the selected period, observed at query time." },
  { label: "Cancellations / expirations", definition: "Subscriptions whose recorded cancelledAt / expiredAt falls in the selected period, regardless of when they were created." },
  { label: "Failed payments", definition: "Payment records with status FAILED created in the selected period; never counted as revenue." },
];
