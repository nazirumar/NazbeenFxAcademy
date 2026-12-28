import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { MiniBars } from "@/components/admin/admin-charts";
import { AnalyticsNav } from "@/components/admin/analytics-nav";
import { requireMinimumRole } from "@/lib/authorization";
import { parseAnalyticsRange } from "@/modules/admin/analytics/filters";
import { getStudentEngagement, parseStudentSort } from "@/modules/admin/analytics/students";
import { parsePositiveInt } from "@/modules/admin/analytics/courses";

interface PageProps { searchParams: Promise<Record<string, string | undefined>> }
export const metadata = { title: "Student learning analytics - Admin" };

export default async function AdminStudentAnalyticsPage({ searchParams }: PageProps) {
  const admin = await requireMinimumRole("ADMIN", "/admin/analytics/students");
  const sp = await searchParams;
  const { range, normalized, invalidCustomRange } = parseAnalyticsRange({ range: sp.range, from: sp.from, to: sp.to });
  const page = parsePositiveInt(sp.page, 1, 1000);
  const sort = parseStudentSort(sp.sort);
  const filters = {
    planId: sp.planId,
    courseId: sp.courseId,
    enrollmentStatus: sp.enrollmentStatus,
    registeredFrom: sp.registeredFrom,
    registeredTo: sp.registeredTo,
  };
  const result = await getStudentEngagement(admin, range, { page, pageSize: 20, sort, ...filters });
  if (!result.ok) return <div className="p-8 text-sm text-muted-foreground">{result.message}</div>;
  const d = result.data;
  const applied = d.filters.applied;
  const qs = (overrides: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    params.set("range", normalized.range);
    if (normalized.from) params.set("from", normalized.from);
    if (normalized.to) params.set("to", normalized.to);
    params.set("sort", sort);
    for (const [k, v] of Object.entries({ ...filters, ...overrides })) {
      if (v !== undefined) params.set(k, v);
      else params.delete(k);
    }
    return params.toString();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Student learning analytics" description={`${d.range.label} · real learning events only. No payment or trading data is shown here.`} crumbs={[{ label: "Admin", href: "/admin" }, { label: "Analytics", href: "/admin/analytics" }, { label: "Student learning" }]} />
      <AnalyticsNav current="students" normalized={normalized} extraParams={{ sort, page: String(page), ...filters }} invalidCustomRange={invalidCustomRange} />

      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Filter cohort</h2>
        <form className="mt-2 flex flex-wrap items-end gap-2 text-xs" action="/admin/analytics/students" method="get">
          <input type="hidden" name="range" value={normalized.range} />
          {normalized.from ? <input type="hidden" name="from" value={normalized.from} /> : null}
          {normalized.to ? <input type="hidden" name="to" value={normalized.to} /> : null}
          <label className="flex flex-col gap-1">Membership plan
            <select name="planId" defaultValue={applied.planId ?? ""} className="rounded border border-border bg-background px-2 py-1">
              <option value="">All plans</option>
              {d.filters.plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1">Course
            <select name="courseId" defaultValue={applied.courseId ?? ""} className="rounded border border-border bg-background px-2 py-1">
              <option value="">All courses</option>
              {d.filters.courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1">Enrollment status
            <select name="enrollmentStatus" defaultValue={applied.enrollmentStatus ?? ""} className="rounded border border-border bg-background px-2 py-1">
              <option value="">Any status</option>
              {["ACTIVE", "COMPLETED", "PAUSED", "CANCELLED"].map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1">Registered from <input name="registeredFrom" type="date" defaultValue={applied.registeredFrom ?? ""} className="rounded border border-border bg-background px-2 py-1" /></label>
          <label className="flex flex-col gap-1">Registered to <input name="registeredTo" type="date" defaultValue={applied.registeredTo ?? ""} className="rounded border border-border bg-background px-2 py-1" /></label>
          <button type="submit" className="rounded border border-border bg-background px-3 py-1 hover:text-primary">Apply</button>
          <Link href={`/admin/analytics/students?${new URLSearchParams({ range: normalized.range, ...(normalized.from ? { from: normalized.from } : {}), ...(normalized.to ? { to: normalized.to } : {}) }).toString()}`} className="rounded border border-border px-3 py-1">Reset</Link>
        </form>
        {d.filters.invalidRegistrationRange ? <p role="alert" className="mt-2 text-xs text-amber-700 dark:text-amber-300">Invalid registration date filter (use YYYY-MM-DD, from ≤ to); ignored.</p> : null}
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-2xl font-semibold tabular-nums">{d.summary.totalAccounts}</p><p className="text-xs text-muted-foreground">Accounts in filtered cohort</p></div>
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-2xl font-semibold tabular-nums">{d.summary.activeInRange}</p><p className="text-xs text-muted-foreground">Active learners in range</p></div>
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-2xl font-semibold tabular-nums">{d.summary.inactiveInRange}</p><p className="text-xs text-muted-foreground">Inactive learners in range</p></div>
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-2xl font-semibold tabular-nums">{d.summary.retentionPercent === null ? "N/A" : `${d.summary.retentionPercent}%`}</p><p className="text-xs text-muted-foreground">Retention: {d.summary.retainedLearners} of {d.summary.previousActiveInRange} previous active</p></div>
        <MiniBars points={d.registrationTrend.slice(-90)} label="Registrations per day (last 90)" unit="users/day" />
      </section>

      <div className="flex flex-wrap gap-1.5 text-xs">
        {(["recent", "name", "enrollments", "activity"] as const).map((key) => (
          <Link key={key} href={`/admin/analytics/students?${qs({ sort: key, page: undefined })}`} className={`rounded-md border border-border px-2 py-1 ${sort === key ? "bg-primary/10 text-primary" : "bg-surface"}`}>Sort: {key}</Link>
        ))}
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th className="p-3">Student</th><th className="p-3">Status</th><th className="p-3">Enrollments (completed)</th>
              <th className="p-3">Lessons completed</th><th className="p-3">Study min</th><th className="p-3">Quiz passed / attempts (avg %)</th><th className="p-3">Last activity</th>
            </tr>
          </thead>
          <tbody>
            {d.rows.length === 0 ? <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No accounts match the selected filters.</td></tr> : d.rows.map((row) => (
              <tr key={row.id} className="border-b border-border/60 last:border-0">
                <td className="p-3"><Link href={`/admin/students/${row.id}`} className="font-medium hover:text-primary">{row.name ?? "Unnamed student"}</Link><span className="block text-[11px] text-muted-foreground">{row.email ?? "No email"}</span></td>
                <td className="p-3">{row.status}</td>
                <td className="p-3 tabular-nums">{row.enrollments} ({row.completedEnrollments})</td>
                <td className="p-3 tabular-nums">{row.lessonCompletionsInRange}</td>
                <td className="p-3 tabular-nums">{Math.round(row.studySecondsInRange / 60)}</td>
                <td className="p-3 tabular-nums">{row.quizPassedInRange} / {row.quizAttemptsInRange}{row.quizAverageScorePercent !== null ? ` (${row.quizAverageScorePercent}%)` : ""}</td>
                <td className="p-3">{row.lastActivityAt ? new Intl.DateTimeFormat("en", { dateStyle: "short" }).format(row.lastActivityAt) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Page {d.page} of {Math.max(1, Math.ceil(d.total / d.pageSize))} · {d.total} accounts</p>
      <div className="flex gap-2 text-xs">
        {page > 1 ? <Link href={`/admin/analytics/students?${qs({ page: String(page - 1) })}`} className="rounded-md border border-border bg-surface px-3 py-1.5">← Previous</Link> : null}
        {page * d.pageSize < d.total ? <Link href={`/admin/analytics/students?${qs({ page: String(page + 1) })}`} className="rounded-md border border-border bg-surface px-3 py-1.5">Next →</Link> : null}
      </div>
      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Metric definitions & privacy</h2>
        <dl className="mt-2 grid gap-2 sm:grid-cols-2">
          {d.definitions.map((item) => <div key={item.label}><dt className="text-xs font-medium">{item.label}</dt><dd className="text-xs text-muted-foreground">{item.definition}</dd></div>)}
        </dl>
      </section>
    </div>
  );
}
