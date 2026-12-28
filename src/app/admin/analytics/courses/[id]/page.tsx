import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { MiniBars } from "@/components/admin/admin-charts";
import { AnalyticsNav } from "@/components/admin/analytics-nav";
import { requireMinimumRole } from "@/lib/authorization";
import { parseAnalyticsRange } from "@/modules/admin/analytics/filters";
import { getCourseDetail } from "@/modules/admin/analytics/courses";

export const metadata = { title: "Course analytics detail — Admin" };

export default async function AdminCourseAnalyticsDetailPage(props: PageProps<"/admin/analytics/courses/[id]">) {
  const admin = await requireMinimumRole("ADMIN", "/admin/analytics/courses/[id]");
  const { id } = await props.params;
  const sp = await props.searchParams;
  const pick = (value: string | string[] | undefined): string | undefined => Array.isArray(value) ? value[0] : value;
  const { range, normalized, invalidCustomRange } = parseAnalyticsRange({ range: pick(sp.range), from: pick(sp.from), to: pick(sp.to) });
  const result = await getCourseDetail(admin, id, range);
  if (!result.ok) {
    if (result.code === "VALIDATION") notFound();
    return <div className="p-8 text-sm text-muted-foreground">{result.message}</div>;
  }
  const d = result.data;
  const m = d.metrics;

  return (
    <div className="space-y-6">
      <PageHeader
        title={d.course.title}
        description={`${range.label} · course-level enrollments, completions, learning progress and quiz activity.`}
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Analytics", href: "/admin/analytics" }, { label: "Courses", href: "/admin/analytics/courses" }, { label: d.course.title }]}
      />
      <AnalyticsNav current="courses/[id]" normalized={normalized} invalidCustomRange={invalidCustomRange} />
      <Link href={`/admin/courses/${d.course.id}`} className="inline-block text-xs text-primary underline">Course management →</Link>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-2xl font-semibold tabular-nums">{m.enrollmentsInRange} / {m.totalEnrollments}</p><p className="text-xs text-muted-foreground">Enrollments (range / all time)</p></div>
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-2xl font-semibold tabular-nums">{m.completionsInRange} / {m.completedEnrollments}</p><p className="text-xs text-muted-foreground">Completions (range / all time)</p></div>
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-2xl font-semibold tabular-nums">{m.completionRatePercent === null ? "N/A" : `${m.completionRatePercent}%`}</p><p className="text-xs text-muted-foreground">Completion rate (all-time completed / enrollments)</p></div>
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-2xl font-semibold tabular-nums">{m.averageProgressPercent === null ? "N/A" : `${m.averageProgressPercent}%`}</p><p className="text-xs text-muted-foreground">Average learning progress</p></div>
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-lg font-semibold tabular-nums">{m.activeEnrollments}</p><p className="text-xs text-muted-foreground">Active enrollments</p></div>
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-lg font-semibold tabular-nums">{m.publishedLessons}</p><p className="text-xs text-muted-foreground">Published lessons</p></div>
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-lg font-semibold tabular-nums">{m.quizPassedInRange} / {m.quizAttemptsInRange}</p><p className="text-xs text-muted-foreground">Quizzes passed / attempts in range</p></div>
        <div className="rounded-xl border border-border bg-surface p-4"><p className="text-lg font-semibold tabular-nums">{Math.round(m.studySecondsInRange / 60)}</p><p className="text-xs text-muted-foreground">Study minutes in range</p></div>
      </section>

      <section className="grid gap-3 lg:grid-cols-3">
        <MiniBars points={d.dailyEnrollments.slice(-90)} label="Daily enrollments (last 90 days of range)" unit="enrollments/day" />
        <MiniBars points={d.dailyCompletions.slice(-90)} label="Daily completions (last 90 days of range)" unit="completions/day" />
        <MiniBars points={d.dailyLessonCompletions.slice(-90)} label="Daily lesson completions (last 90 days of range)" unit="lessons/day" />
      </section>

      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Metric definitions</h2>
        <dl className="mt-2 grid gap-2 sm:grid-cols-2">
          {d.definitions.map((item) => <div key={item.label}><dt className="text-xs font-medium">{item.label}</dt><dd className="text-xs text-muted-foreground">{item.definition}</dd></div>)}
        </dl>
      </section>
    </div>
  );
}
