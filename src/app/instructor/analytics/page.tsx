import { PageHeader } from "@/components/shared/page-header";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getTeachingAnalytics } from "@/modules/instructors/analytics";

export const metadata = { title: "Teaching analytics — Instructor" };

export default async function InstructorAnalyticsPage() {
  const user = await requireAuthenticatedUser("/instructor/analytics");
  const a = await getTeachingAnalytics(user, 30);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Teaching analytics (30 days)"
        description="Your actions and your students' outcomes, reported separately. These are signals for reflection — student pass rates are one input, never a teaching-quality score, and trading results are never used."
        crumbs={[{ label: "Instructor", href: "/instructor" }, { label: "Analytics" }]}
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card title="Courses" value={String(a.courses.assigned)} note="assigned to you" />
        <Card title="Active students" value={String(a.students.active)} note={`${a.students.completionRate}% of enrollments completed`} />
        <Card title="Lessons completed" value={String(a.lessons.completedInWindow)} note="in your courses (30d)" />
        <Card title="Answers posted" value={String(a.questions.answeredByMe)} note={`${a.questions.total} question thread(s) total`} />
        <Card title="Graded by you" value={String(a.assessments.gradedByMe)} note="short-answer reviews" />
        <Card title="Submissions" value={String(a.assessments.submissions)} note={a.assessments.averageScore !== null ? `avg score ${a.assessments.averageScore}%` : "no scores yet"} />
        <Card title="Sessions hosted" value={String(a.live.sessionsHosted)} note={`${a.live.averageAttendance} avg attendance`} />
        <Card title="Mentorship" value={`${a.mentorship.programs} · ${a.mentorship.participants}`} note={`${a.mentorship.assignmentsCreated} assignments · ${a.mentorship.appointmentsCompleted} sessions completed`} />
      </div>
      <section className="rounded-xl border border-border bg-surface p-4 text-sm">
        <h2 className="font-semibold">Student feedback (approved, anonymous)</h2>
        <p className="mt-1 text-muted-foreground">
          {a.mentorship.feedbackAverage !== null ? `${a.mentorship.feedbackAverage} / 5 across ${a.mentorship.feedbackCount} moderated submission(s).` : "No approved feedback yet — students submit via /dashboard/instructors."}
        </p>
      </section>
    </div>
  );
}

function Card({ title, value, note }: { title: string; value: string; note: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{title}</p>
      <p className="mt-1 text-xs text-muted-foreground">{note}</p>
    </div>
  );
}
