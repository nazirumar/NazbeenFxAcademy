import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { MiniBars, Money } from "@/components/admin/admin-charts";
import { requireMinimumRole } from "@/lib/authorization";
import { getDashboardMetrics } from "@/modules/admin/metrics";

interface OverviewPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

export const metadata = { title: "Overview — Admin" };

export default async function AdminOverviewPage({ searchParams }: OverviewPageProps) {
  const admin = await requireMinimumRole("ADMIN", "/admin/overview");
  const query = await searchParams;
  const rangeKey = ["7d", "30d", "90d"].includes(query.range ?? "") ? query.range! : "30d";
  const result = await getDashboardMetrics(admin, rangeKey);
  if (!result.ok) {
    return <div className="p-8 text-sm text-muted-foreground">{result.message}</div>;
  }
  const m = result.data;
  const deltaUsers = m.users.newInPrevious === 0 ? null : Math.round(((m.users.newInRange - m.users.newInPrevious) / m.users.newInPrevious) * 100);
  const deltaCompletions = m.courses.completionsInPrevious === 0 ? null : Math.round(((m.courses.completions - m.courses.completionsInPrevious) / m.courses.completionsInPrevious) * 100);
  const warnings: string[] = [];
  if (m.operations.webhookFailures > 0) warnings.push(`${m.operations.webhookFailures} failed webhook event(s)`);
  if (m.operations.refundPending > 0) warnings.push(`${m.operations.refundPending} refund(s) awaiting provider confirmation`);
  if (m.operations.securityUnreviewed > 0) warnings.push(`${m.operations.securityUnreviewed} unreviewed security event(s)`);
  if (m.team.pendingApplications > 0) warnings.push(`${m.team.pendingApplications} instructor application(s) awaiting review`);
  if (m.community.openReports > 0) warnings.push(`${m.community.openReports} open community report(s)`);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform overview"
        description={`Last ${m.range.label} · compared with the previous equal-length period. Pending payments are never counted as collected revenue.`}
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Overview" }]}
        actions={
          <div className="flex gap-1.5 text-xs">
            {["7d", "30d", "90d"].map((range) => (
              <Link key={range} href={`/admin/overview?range=${range}`} className={`rounded-md border border-border px-2.5 py-1.5 ${range === rangeKey ? "bg-primary/10 text-primary" : "bg-surface hover:text-primary"}`}>{range}</Link>
            ))}
          </div>
        }
      />

      {warnings.length > 0 ? (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
          <p className="font-medium">Operational warnings</p>
          <ul className="mt-1 list-inside list-disc text-xs text-muted-foreground">
            {warnings.map((warning) => <li key={warning}>{warning}</li>)}
          </ul>
        </div>
      ) : null}

      <section aria-label="Users" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.users.total}</p><p className="text-xs text-muted-foreground">Registered users</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.users.active}</p><p className="text-xs text-muted-foreground">Active · {m.users.suspended} suspended · {m.users.banned} banned</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.users.newInRange}</p><p className="text-xs text-muted-foreground">New registrations{deltaUsers !== null ? ` · ${deltaUsers >= 0 ? "+" : ""}${deltaUsers}% vs previous` : " (no comparable previous data)"}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.team.instructors}/{m.team.mentors}</p><p className="text-xs text-muted-foreground">Active instructors / program mentors</p></CardContent></Card>
      </section>

      <section aria-label="Courses" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.courses.total}</p><p className="text-xs text-muted-foreground">{m.courses.published} published · {m.courses.draft} draft · {m.courses.inReview} in review · {m.courses.archived} archived</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.courses.enrollments}</p><p className="text-xs text-muted-foreground">Enrollments (all time)</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.courses.completions}</p><p className="text-xs text-muted-foreground">Completions in range{deltaCompletions !== null ? ` · ${deltaCompletions >= 0 ? "+" : ""}${deltaCompletions}% vs previous` : ""}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{m.community.openReports}</p><p className="text-xs text-muted-foreground">Open community reports · {m.community.totalThreads} threads</p></CardContent></Card>
      </section>

      <section aria-label="Finance" className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Financial operations ({m.range.label})</h2>
        <p className="mt-1 text-xs text-muted-foreground">{m.financial.note}</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div><p className="text-lg font-semibold"><Money minor={m.financial.succeededMinor} currency={m.financial.currency} /></p><p className="text-xs text-muted-foreground">Successful ({m.financial.succeededCount})</p></div>
          <div><p className="text-lg font-semibold"><Money minor={m.financial.pendingMinor} currency={m.financial.currency} /></p><p className="text-xs text-muted-foreground">Pending — not revenue ({m.financial.pendingCount})</p></div>
          <div><p className="text-lg font-semibold">{m.financial.failedCount}</p><p className="text-xs text-muted-foreground">Failed</p></div>
          <div><p className="text-lg font-semibold"><Money minor={m.financial.refundedMinor} currency={m.financial.currency} /></p><p className="text-xs text-muted-foreground">Processed refunds ({m.financial.refundedCount})</p></div>
          <div><p className="text-lg font-semibold"><Money minor={m.financial.netCollectedMinor} currency={m.financial.currency} /></p><p className="text-xs text-muted-foreground">Net collected (in range)</p></div>
          <div><p className="text-lg font-semibold">{m.financial.subscriptionRevenueMinor !== null ? <Money minor={m.financial.subscriptionRevenueMinor} currency={m.financial.currency} /> : <span className="text-muted-foreground">Unavailable</span>}</p><p className="text-xs text-muted-foreground">Active subscription value</p></div>
        </div>
      </section>

      <section aria-label="Trends" className="grid gap-3 lg:grid-cols-2">
        <MiniBars points={m.registrations} label="New registrations per day" unit="users/day" />
        <MiniBars points={m.payments} label="Successful payments per day" unit="payments/day" />
      </section>

      <section aria-label="Pending approvals" className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Pending approval tasks</h2>
        {m.pendingApprovals.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">No pending approval requests.</p> : (
          <ul className="mt-2 space-y-1.5 text-sm">
            {m.pendingApprovals.map((approval) => (
              <li key={approval.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/40 px-3 py-2">
                <span>{approval.kind.replaceAll("_", " ").toLowerCase()} <span className="text-xs text-muted-foreground">· by {approval.requesterEmail}</span></span>
                <Link href="/admin/roles" className="text-xs text-primary underline">Review →</Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Recent admin activity" className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Recent administrative activity</h2>
        <ul className="mt-2 space-y-1 text-sm">
          {m.recentAdminActivity.slice(0, 8).map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-1.5 last:border-0">
              <span className="font-mono text-xs">{entry.action}</span>
              <span className="text-xs text-muted-foreground">{entry.actorEmail ?? "system"} · {new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "short" }).format(entry.createdAt)}</span>
            </li>
          ))}
        </ul>
        <Link href="/admin/audit-logs" className="mt-2 inline-block text-xs text-primary underline">Full audit log →</Link>
      </section>

      <section aria-label="Quick actions" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { href: "/admin/students", label: "Manage users" },
          { href: "/admin/instructors/applications", label: "Review instructor applications" },
          { href: "/admin/community", label: "Moderation queue" },
          { href: "/admin/reports", label: "Reports & exports" },
        ].map((action) => (
          <Link key={action.href} href={action.href} className="rounded-xl border border-border bg-surface p-3 text-sm hover:border-primary/60 hover:text-primary">
            {action.label} →
          </Link>
        ))}
      </section>

      <section aria-label="Role distribution" className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Role distribution</h2>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {m.users.byRole.map((role) => <Badge key={role.role} variant="outline" className="font-normal">{role.role.toLowerCase()} · {role.count}</Badge>)}
        </div>
      </section>
    </div>
  );
}
