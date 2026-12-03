import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";
import { formatMinor } from "@/modules/billing/money";

const generatedAt = new Date();
const ninetyDaysAgo = new Date(Date.now() - 90 * 86_400_000);

export const metadata = { title: "Revenue — Nazbeen Academy Admin" };

export default async function AdminRevenuePage() {
  await requireMinimumRole("ADMIN", "/admin/revenue");

  const [successAgg, refundAgg, failedCount, activeSubs, monthly] = await Promise.all([
    db.payment.aggregate({
      where: { status: { in: ["SUCCESS", "PARTIALLY_REFUNDED"] } },
      _sum: { amountPaidMinor: true, feesMinor: true },
      _count: true,
    }),
    db.payment.aggregate({
      where: { refundedMinor: { gt: 0 } },
      _sum: { refundedMinor: true },
    }),
    db.payment.count({ where: { status: "FAILED" } }),
    db.subscription.count({ where: { status: "ACTIVE" } }),
    db.payment.groupBy({
      by: ["status"],
      where: { createdAt: { gte: ninetyDaysAgo } },
      _count: true,
      _sum: { amountPaidMinor: true },
    }),
  ]);

  const gross = successAgg._sum.amountPaidMinor ?? 0;
  const fees = successAgg._sum.feesMinor ?? 0;
  const refunded = refundAgg._sum.refundedMinor ?? 0;
  const net = gross - fees - refunded;
  const monthlyRows = Object.fromEntries(monthly.map((row) => [row.status, row._count]));
  const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Revenue"
        description="Verified collections only — pending transactions are never counted as revenue. Net = gross − provider fees − refunds."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Revenue" }]}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Verified gross (NGN)</p><p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{formatMinor(gross, "NGN")}</p></CardContent></Card>
        <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Provider fees</p><p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{formatMinor(fees, "NGN")}</p></CardContent></Card>
        <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Refunded</p><p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{formatMinor(refunded, "NGN")}</p></CardContent></Card>
        <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Net collected</p><p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{formatMinor(net, "NGN")}</p></CardContent></Card>
        <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Active subscriptions</p><p className="mt-1 text-xl font-semibold text-foreground">{activeSubs}</p></CardContent></Card>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Failed payments (all time)</p><p className="mt-1 text-xl font-semibold text-foreground">{failedCount}</p></CardContent></Card>
        <Card><CardContent className="p-5">
          <p className="text-xs text-muted-foreground">Last 90 days by status</p>
          <ul className="mt-2 space-y-1 text-sm text-foreground">
            {Object.entries(monthlyRows).map(([status, count]) => (
              <li key={status} className="flex justify-between"><span>{status}</span><span className="tabular-nums">{count}</span></li>
            ))}
            {Object.keys(monthlyRows).length === 0 ? <li className="text-muted-foreground">No activity.</li> : null}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">Generated {dateFormatter.format(generatedAt)}</p>
        </CardContent></Card>
      </div>
    </div>
  );
}
