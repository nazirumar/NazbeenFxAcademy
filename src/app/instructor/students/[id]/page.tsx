import { PageHeader } from "@/components/shared/page-header";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getAssignedStudentProfile } from "@/modules/instructors/workspace";

interface StudentProfilePageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}

export default async function InstructorStudentPage({ params, searchParams }: StudentProfilePageProps) {
  const user = await requireAuthenticatedUser("/instructor/students");
  const { id } = await params;
  const query = await searchParams;
  const courseId = query.course ?? "";
  if (!courseId) {
    return <div className="p-8 text-sm text-muted-foreground">Open this page from a course context (?course=…).</div>;
  }
  const result = await getAssignedStudentProfile(user, id, courseId);
  if (!result.ok || !result.data) {
    return <div className="p-8 text-sm text-muted-foreground">{result.message ?? "Not authorized."}</div>;
  }
  const data = result.data;
  return (
    <div className="space-y-6">
      <PageHeader
        title={data.displayName}
        description={`${data.courseTitle} · ${data.enrollmentStatus.toLowerCase()} · ${data.progress}% progress${data.completedAt ? " · completed" : ""}`}
        crumbs={[{ label: "Instructor", href: "/instructor" }, { label: "Students", href: "/instructor/students" }, { label: data.displayName }]}
      />
      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Lesson progress</h2>
        <ul className="mt-2 space-y-1 text-sm">
          {data.lessons.length === 0 ? <li className="text-muted-foreground">No lesson activity yet.</li> : data.lessons.map((lesson) => (
            <li key={lesson.title} className="flex items-center justify-between rounded-md bg-secondary/40 px-2.5 py-1.5">
              <span>{lesson.title}</span>
              <span className="text-xs text-muted-foreground">{lesson.status.toLowerCase()}{lesson.completedAt ? ` · ${new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(lesson.completedAt)}` : ""}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Quiz attempts {data.quizAttempts === null ? "(unauthorized)" : ""}</h2>
        {data.quizAttempts === null ? (
          <p className="mt-1 text-xs text-muted-foreground">Your assignment does not include REVIEW_ASSESSMENTS — scores are hidden.</p>
        ) : data.quizAttempts.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">No submitted attempts yet.</p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm">
            {data.quizAttempts.map((attempt, index) => (
              <li key={index} className="flex items-center justify-between rounded-md bg-secondary/40 px-2.5 py-1.5">
                <span>{attempt.quizTitle}</span>
                <span className="text-xs text-muted-foreground">{attempt.scorePercent ?? "?"}% · {attempt.passed ? "passed" : "not passed"}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted-foreground">Grading keys and correct answers are never exposed through this view — grading happens in the assessments workspace.</p>
      </section>
      <div className="grid gap-3 sm:grid-cols-2">
        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">Milestones</h2>
          {data.milestones.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">None earned yet.</p> : (
            <ul className="mt-1 space-y-1 text-sm text-muted-foreground">
              {data.milestones.map((milestone) => <li key={milestone.title}>{milestone.title} · {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(milestone.earnedAt)}</li>)}
            </ul>
          )}
        </section>
        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">Course goals (active)</h2>
          {data.activeGoals === null || data.activeGoals.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">No active goals for this course.</p> : (
            <ul className="mt-1 space-y-1 text-sm text-muted-foreground">
              {data.activeGoals.map((goal) => <li key={goal.title}>{goal.title} — {goal.currentValue}/{goal.targetValue ?? "—"}</li>)}
            </ul>
          )}
        </section>
      </div>
      <p className="text-xs text-muted-foreground">Private teaching notes, journals, AI conversations, broker credentials and payment records are not accessible here — by design.</p>
    </div>
  );
}
