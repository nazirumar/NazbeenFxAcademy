import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { MiniBars, Money } from "@/components/admin/admin-charts";
import { AnalyticsNav } from "@/components/admin/analytics-nav";
import { requireMinimumRole } from "@/lib/authorization";
import { parseAnalyticsRange } from "@/modules/admin/analytics/filters";
import { getAnalyticsOverview } from "@/modules/admin/analytics/overview";

interface PageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

export const metadata = { title: "Analytics - Admin" };

function delta(current: number, previous: number): string {
  if (previous === 0) return current === 0 ? "no previous data" : "+100% vs previous";
  const value = Math.round(((current - previous) / previous) * 100);
  return `${value >= 0 ? "+" : ""}${value}% vs previous`;
}

export default async function AdminAnalyticsPage({ searchParams }: PageProps) {
  const admin = await requireMinimumRole("ADMIN", "/admin/analytics");
  const sp = await searchParams;
  const { range, normalized, invalidCustomRange } = parseAnalyticsRange({ range: sp.range, from: sp.from, to: sp.to });
  const result = await getAnalyticsOverview(admin, range);
  if (!result.ok) return <div className="p-8 text-sm text-muted-foreground">{result.message}</div>;
  const m = result.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics overview"
        description={`${m.range.label} (${m.range.from.toISOString().slice(0, 10)} to ${m.range.to.toISOString().slice(0, 10)} UTC). Metrics are computed from real records; pending/failed payments are excluded from revenue.`}
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Analytics" }]}
      />
      <AnalyticsNav current="overview" normalized={normalized} invalidCustomRange={invalidCustomRange} />

      <section aria-label="Key metrics" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.users.totalRegistered}</p><p className="text-xs text-muted-foreground">Total registered accounts</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.users.newInRange}</p><p className="text-xs text-muted-foreground">New registrations ({delta(m.users.newInRange, m.users.newInPrevious)})</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.users.activeLearnersInRange}</p><p className="text-xs text-muted-foreground">Active learners ({delta(m.users.activeLearnersInRange, m.users.activeLearnersInPrevious)})</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.users.retentionPercent === null ? "N/A" : `${m.users.retentionPercent}%`}</p><p className="text-xs text-muted-foreground">Retention: {m.users.retainedLearners} of {m.users.activeLearnersInPrevious} previous active learners</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.learning.publishedCourses}</p><p className="text-xs text-muted-foreground">Published courses</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.learning.totalEnrollments}</p><p className="text-xs text-muted-foreground">Total enrollments (all time)</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.learning.enrollmentsInRange}</p><p className="text-xs text-muted-foreground">New enrollments in range</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.learning.completedCoursesInRange}</p><p className="text-xs text-muted-foreground">Completed enrollments in range ({delta(m.learning.completedCoursesInRange, m.learning.completedCoursesInPrevious)})</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.learning.completionRatePercent === null ? "N/A" : `${m.learning.completionRatePercent}%`}</p><p className="text-xs text-muted-foreground">Completion rate (all-time completed / all enrollments)</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.memberships.activeMemberships}</p><p className="text-xs text-muted-foreground">Active memberships (current, not revenue)</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.memberships.newSubscriptionsInRange}</p><p className="text-xs text-muted-foreground">New subscription records in range</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.users.activeAccounts}</p><p className="text-xs text-muted-foreground">Active accounts</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.users.suspendedAccounts}</p><p className="text-xs text-muted-foreground">Suspended / banned accounts</p></CardContent></Card>
      </section>

      <section aria-label="Revenue" className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Verified payments & revenue</h2>
        <p className="mt-1 text-xs text-muted-foreground">{m.revenue.note}</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div><p className="text-lg font-semibold"><Money minor={m.revenue.verifiedGrossMinor} currency={m.revenue.currency} /></p><p className="text-xs text-muted-foreground">Verified gross ({m.revenue.verifiedGrossCount})</p></div>
          <div><p className="text-lg font-semibold"><Money minor={m.revenue.refundedMinor} currency={m.revenue.currency} /></p><p className="text-xs text-muted-foreground">Processed refunds ({m.revenue.refundCount})</p></div>
          <div><p className="text-lg font-semibold"><Money minor={m.revenue.netCollectedMinor} currency={m.revenue.currency} /></p><p className="text-xs text-muted-foreground">Net collected</p></div>
          <div><p className="text-lg font-semibold"><Money minor={m.revenue.pendingMinor} currency={m.revenue.currency} /></p><p className="text-xs text-muted-foreground">Pending (not revenue) ({m.revenue.pendingCount})</p></div>
          <div><p className="text-lg font-semibold tabular-nums">{m.revenue.failedCount}</p><p className="text-xs text-muted-foreground">Failed payments</p></div>
        </div>
      </section>

      <section aria-label="Trends" className="grid gap-3 lg:grid-cols-2">
        <MiniBars points={m.registrations.slice(-90)} label="New registrations per day (last 90 days of range)" unit="users/day" />
        <MiniBars points={m.enrollments.slice(-90)} label="New enrollments per day (last 90 days of range)" unit="enrollments/day" />
      </section>

      <section aria-label="Definitions" className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Metric definitions</h2>
        <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
          {m.definitions.map((d) => (
            <div key={d.label}>
              <dt className="font-medium">{d.label}</dt>
              <dd className="text-xs text-muted-foreground">{d.definition}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-label="Recent platform activity" className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Recent platform activity</h2>
        {m.recentActivity.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No recent activity recorded.</p> : (
          <ul className="mt-2 space-y-1 text-sm">
            {m.recentActivity.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-1.5 last:border-0">
                <span className="font-mono text-xs">{entry.action}</span>
                <span className="text-xs text-muted-foreground">{entry.actorEmail ?? "system"} · {new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "short" }).format(entry.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
