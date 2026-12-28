import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { MiniBars, Money } from "@/components/admin/admin-charts";
import { AnalyticsNav } from "@/components/admin/analytics-nav";
import { requireMinimumRole } from "@/lib/authorization";
import { parseAnalyticsRange, rangeQueryString } from "@/modules/admin/analytics/filters";
import { getRevenueAnalytics } from "@/modules/admin/analytics/revenue";
import { getMembershipAnalytics } from "@/modules/admin/analytics/memberships";

interface PageProps { searchParams: Promise<Record<string, string | undefined>> }
export const metadata = { title: "Revenue analytics - Admin" };

export default async function AdminRevenueAnalyticsPage({ searchParams }: PageProps) {
  const admin = await requireMinimumRole("ADMIN", "/admin/analytics/revenue");
  const sp = await searchParams;
  const { range, normalized, invalidCustomRange } = parseAnalyticsRange({ range: sp.range, from: sp.from, to: sp.to });
  const [result, membershipResult] = await Promise.all([
    getRevenueAnalytics(admin, range),
    getMembershipAnalytics(admin, range),
  ]);
  if (!result.ok) return <div className="p-8 text-sm text-muted-foreground">{result.message}</div>;
  if (!membershipResult.ok) return <div className="p-8 text-sm text-muted-foreground">{membershipResult.message}</div>;
  const d = result.data;
  const t = d.totals;
  const mem = membershipResult.data;

  return (
    <div className="space-y-6">
      <PageHeader title="Revenue analytics" description={`${range.label} · verified payments and processed refunds only. No MRR estimates.`} crumbs={[{ label: "Admin", href: "/admin" }, { label: "Analytics", href: "/admin/analytics" }, { label: "Revenue" }]} />
      <AnalyticsNav current="revenue" normalized={normalized} invalidCustomRange={invalidCustomRange} />
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-2xl font-semibold"><Money minor={t.verifiedGrossMinor} currency={d.currency} /></p><p className="text-xs text-muted-foreground">Verified gross ({t.verifiedCount} payments)</p></div>
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-2xl font-semibold"><Money minor={t.netCollectedMinor} currency={d.currency} /></p><p className="text-xs text-muted-foreground">Net collected after processed refunds</p></div>
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-2xl font-semibold"><Money minor={t.oneTimeGrossMinor} currency={d.currency} /></p><p className="text-xs text-muted-foreground">One-time purchases ({t.oneTimeCount})</p></div>
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-2xl font-semibold"><Money minor={t.recurringGrossMinor} currency={d.currency} /></p><p className="text-xs text-muted-foreground">Recurring plan payments ({t.recurringCount})</p></div>
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-lg font-semibold"><Money minor={t.refundedMinor} currency={d.currency} /></p><p className="text-xs text-muted-foreground">Processed refunds ({t.refundCount})</p></div>
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-lg font-semibold"><Money minor={t.pendingMinor} currency={d.currency} /></p><p className="text-xs text-muted-foreground">Pending — not revenue ({t.pendingCount})</p></div>
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-lg font-semibold tabular-nums">{t.failedCount} / {t.abandonedCount}</p><p className="text-xs text-muted-foreground">Failed / abandoned payments</p></div>
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-lg font-semibold"><Money minor={t.couponDiscountMinor} currency={d.currency} /></p><p className="text-xs text-muted-foreground">Coupon discounts on verified payments</p></div>
      </section>

      <p className="rounded-xl border border-border bg-surface p-3 text-xs text-muted-foreground">{d.note}</p>

      <section className="grid gap-3 lg:grid-cols-3">
        <MiniBars points={d.dailyGross.slice(-90).map((p) => ({ bucket: p.bucket, value: Math.round(p.value / 100) }))} label="Daily verified gross (last 90 days of range)" unit={`${d.currency} (major units)`} />
        <MiniBars points={d.dailyNet.slice(-90).map((p) => ({ bucket: p.bucket, value: Math.round(p.value / 100) }))} label="Daily net collected (last 90 days of range)" unit={`${d.currency} (major units)`} />
        <MiniBars points={d.dailyRefunds.slice(-90).map((p) => ({ bucket: p.bucket, value: Math.round(p.value / 100) }))} label="Daily processed refunds (last 90 days of range)" unit={`${d.currency} (major units)`} />
      </section>

      <section className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border text-muted-foreground"><tr><th className="p-3">Plan</th><th className="p-3">Type</th><th className="p-3">Verified payments</th><th className="p-3">Verified gross</th><th className="p-3">Discounts</th><th className="p-3">Refunds</th><th className="p-3">Net</th></tr></thead>
          <tbody>
            {d.byPlan.length === 0 ? <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No verified payments in this period.</td></tr> : d.byPlan.map((row) => (
              <tr key={row.key} className="border-b border-border/60 last:border-0">
                <td className="p-3 font-medium">{row.label}</td><td className="p-3">{row.kind.replace("_", " ")}</td>
                <td className="p-3 tabular-nums">{row.verifiedCount}</td><td className="p-3"><Money minor={row.verifiedGrossMinor} currency={row.currency} /></td>
                <td className="p-3"><Money minor={row.discountMinor} currency={row.currency} /></td><td className="p-3"><Money minor={row.refundedMinor} currency={row.currency} /></td>
                <td className="p-3"><Money minor={row.verifiedGrossMinor - row.refundedMinor} currency={row.currency} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="space-y-4 rounded-xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Membership lifecycle</h2>
          <a href={`/api/admin/analytics/export?dataset=memberships&${rangeQueryString(normalized)}`} className="text-xs text-primary underline">Export memberships CSV ↓</a>
        </div>
        <p className="text-xs text-muted-foreground">{mem.note}</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div><p className="text-lg font-semibold tabular-nums">{mem.totals.activeSubscriptions}</p><p className="text-xs text-muted-foreground">Active subscriptions (snapshot)</p></div>
          <div><p className="text-lg font-semibold tabular-nums">{mem.totals.newSubscriptions}</p><p className="text-xs text-muted-foreground">New subscriptions in range</p></div>
          <div><p className="text-lg font-semibold tabular-nums">{mem.totals.renewals}</p><p className="text-xs text-muted-foreground">Renewals in range</p></div>
          <div><p className="text-lg font-semibold tabular-nums">{mem.totals.cancellationsInRange}</p><p className="text-xs text-muted-foreground">Cancellations in range</p></div>
          <div><p className="text-lg font-semibold tabular-nums">{mem.totals.expirationsInRange}</p><p className="text-xs text-muted-foreground">Expirations in range</p></div>
          <div><p className="text-lg font-semibold tabular-nums">{mem.totals.failedPayments}</p><p className="text-xs text-muted-foreground">Failed payments</p></div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border text-muted-foreground"><tr><th className="p-2">Plan</th><th className="p-2">Type</th><th className="p-2">Active</th><th className="p-2">New</th><th className="p-2">Renewals</th><th className="p-2">Cancellations</th><th className="p-2">Expirations</th></tr></thead>
            <tbody>
              {mem.byPlan.length === 0 ? <tr><td colSpan={7} className="p-4 text-center text-muted-foreground">No membership records.</td></tr> : mem.byPlan.map((row) => (
                <tr key={row.key} className="border-b border-border/60 last:border-0">
                  <td className="p-2 font-medium">{row.label}</td><td className="p-2">{row.kind.replace("_", " ")}</td>
                  <td className="p-2 tabular-nums">{row.activeSubscriptions}</td><td className="p-2 tabular-nums">{row.newSubscriptions}</td>
                  <td className="p-2 tabular-nums">{row.renewals}</td><td className="p-2 tabular-nums">{row.cancellations}</td><td className="p-2 tabular-nums">{row.expirations}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {mem.statusBreakdown.length > 0 ? (
          <p className="text-xs text-muted-foreground">Created in range by status: {mem.statusBreakdown.map((s) => `${s.status} ${s.count}`).join(" · ")}</p>
        ) : <p className="text-xs text-muted-foreground">No subscriptions created in this period.</p>}
        <dl className="grid gap-2 sm:grid-cols-2">
          {mem.definitions.map((item) => <div key={item.label}><dt className="text-xs font-medium">{item.label}</dt><dd className="text-xs text-muted-foreground">{item.definition}</dd></div>)}
        </dl>
      </section>

      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Metric definitions</h2>
        <dl className="mt-2 grid gap-2 sm:grid-cols-2">
          {d.definitions.map((item) => <div key={item.label}><dt className="text-xs font-medium">{item.label}</dt><dd className="text-xs text-muted-foreground">{item.definition}</dd></div>)}
        </dl>
        <Link href="/admin/revenue" className="mt-2 inline-block text-xs text-primary underline">All-time revenue ledger →</Link>
      </section>
    </div>
  );
}
