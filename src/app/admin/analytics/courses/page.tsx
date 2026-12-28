import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { AnalyticsNav } from "@/components/admin/analytics-nav";
import { requireMinimumRole } from "@/lib/authorization";
import { parseAnalyticsRange } from "@/modules/admin/analytics/filters";
import { getCoursePerformance, parseCourseSort, parsePositiveInt } from "@/modules/admin/analytics/courses";

interface PageProps { searchParams: Promise<Record<string, string | undefined>> }
export const metadata = { title: "Course performance - Admin" };

export default async function AdminCourseAnalyticsPage({ searchParams }: PageProps) {
  const admin = await requireMinimumRole("ADMIN", "/admin/analytics/courses");
  const sp = await searchParams;
  const { range, normalized, invalidCustomRange } = parseAnalyticsRange({ range: sp.range, from: sp.from, to: sp.to });
  const page = parsePositiveInt(sp.page, 1, 1000);
  const sort = parseCourseSort(sp.sort);
  const result = await getCoursePerformance(admin, range, { page, pageSize: 20, sort });
  if (!result.ok) return <div className="p-8 text-sm text-muted-foreground">{result.message}</div>;
  const d = result.data;
  const qs = (overrides: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    params.set("range", normalized.range);
    if (normalized.from) params.set("from", normalized.from);
    if (normalized.to) params.set("to", normalized.to);
    params.set("sort", sort);
    for (const [k, v] of Object.entries(overrides)) {
      if (v !== undefined) params.set(k, v);
      else params.delete(k);
    }
    return params.toString();
  };
  const sortLink = (key: string) => `/admin/analytics/courses?${qs({ sort: key, page: undefined })}`;

  return (
    <div className="space-y-6">
      <PageHeader title="Course performance" description={`${d.range.label} · recorded enrollments, completions, lessons and quizzes only.`} crumbs={[{ label: "Admin", href: "/admin" }, { label: "Analytics", href: "/admin/analytics" }, { label: "Courses" }]} />
      <AnalyticsNav current="courses" normalized={normalized} extraParams={{ sort, page: String(page) }} invalidCustomRange={invalidCustomRange} />
      <div className="flex flex-wrap gap-1.5 text-xs">
        {(["enrollments", "completions", "activity", "title"] as const).map((key) => (
          <Link key={key} href={sortLink(key)} className={`rounded-md border border-border px-2 py-1 ${sort === key ? "bg-primary/10 text-primary" : "bg-surface"}`}>Sort: {key}</Link>
        ))}
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th className="p-3">Course</th><th className="p-3">Status</th><th className="p-3">Enrollments (range / all)</th>
              <th className="p-3">Completions (range / all)</th><th className="p-3">Completion rate</th><th className="p-3">Avg. progress</th>
              <th className="p-3">Lesson completions</th><th className="p-3">Quiz passed / attempts</th><th className="p-3">Study min</th>
            </tr>
          </thead>
          <tbody>
            {d.rows.length === 0 ? <tr><td colSpan={9} className="p-6 text-center text-muted-foreground">No courses recorded.</td></tr> : d.rows.map((row) => (
              <tr key={row.id} className="border-b border-border/60 last:border-0">
                <td className="p-3"><Link href={`/admin/analytics/courses/${row.id}?${qs({})}`} className="font-medium hover:text-primary">{row.title}</Link></td>
                <td className="p-3">{row.status}</td>
                <td className="p-3 tabular-nums">{row.enrollmentsInRange} / {row.totalEnrollments}</td>
                <td className="p-3 tabular-nums">{row.completionsInRange} / {row.completedEnrollments}</td>
                <td className="p-3 tabular-nums">{row.completionRatePercent === null ? "N/A" : `${row.completionRatePercent}%`}</td>
                <td className="p-3 tabular-nums">{row.averageProgressPercent === null ? "N/A" : `${row.averageProgressPercent}%`}</td>
                <td className="p-3 tabular-nums">{row.lessonCompletionsInRange}</td>
                <td className="p-3 tabular-nums">{row.quizPassedInRange} / {row.quizAttemptsInRange}</td>
                <td className="p-3 tabular-nums">{Math.round(row.studySecondsInRange / 60)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Page {d.page} of {Math.max(1, Math.ceil(d.total / d.pageSize))} · {d.total} courses</p>
      <div className="flex gap-2 text-xs">
        {page > 1 ? <Link href={`/admin/analytics/courses?${qs({ page: String(page - 1) })}`} className="rounded-md border border-border bg-surface px-3 py-1.5">← Previous</Link> : null}
        {page * d.pageSize < d.total ? <Link href={`/admin/analytics/courses?${qs({ page: String(page + 1) })}`} className="rounded-md border border-border bg-surface px-3 py-1.5">Next →</Link> : null}
      </div>
      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Metric definitions</h2>
        <dl className="mt-2 grid gap-2 sm:grid-cols-2">
          {d.definitions.map((item) => <div key={item.label}><dt className="text-xs font-medium">{item.label}</dt><dd className="text-xs text-muted-foreground">{item.definition}</dd></div>)}
        </dl>
      </section>
    </div>
  );
}
