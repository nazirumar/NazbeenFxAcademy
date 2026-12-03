import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";

/** Admin progress review — real per-student aggregates computed from source records. */
export default async function AdminProgressPage() {
  await requireMinimumRole("ADMIN", "/admin/learning");
  const students = await db.user.findMany({
    where: { role: "STUDENT" },
    select: {
      id: true, name: true, email: true,
      enrollments: { select: { status: true, progress: true } },
      lessonProgress: { select: { status: true } },
      quizAttempts: { select: { passed: true, scorePercent: true } },
      pathEnrollments: { select: { status: true } },
    },
    orderBy: { name: "asc" },
    take: 100,
  });
  const rows = students.map((student) => {
    const completedCourses = student.enrollments.filter((row) => row.status === "COMPLETED").length;
    const activeCourses = student.enrollments.filter((row) => row.status === "ACTIVE").length;
    const lessonsCompleted = student.lessonProgress.filter((row) => row.status === "COMPLETED").length;
    const scored = student.quizAttempts.filter((row) => row.scorePercent !== null);
    const averageScore = scored.length > 0 ? Math.round(scored.reduce((sum, row) => sum + (row.scorePercent ?? 0), 0) / scored.length) : null;
    return {
      name: student.name,
      email: student.email,
      completedCourses,
      activeCourses,
      lessonsCompleted,
      quizAttempts: student.quizAttempts.length,
      quizPasses: student.quizAttempts.filter((row) => row.passed).length,
      averageScore,
      pathEnrollments: student.pathEnrollments.length,
    };
  }).sort((a, b) => b.lessonsCompleted - a.lessonsCompleted);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student progress"
        description="Aggregates computed live from enrollments, lesson progress and quiz attempts — no cached or fabricated values."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Learning", href: "/admin/learning" }, { label: "Progress" }]}
      />
      {rows.length === 0 ? (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No students yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="p-3">Student</th>
                <th className="p-3">Courses</th>
                <th className="p-3">Lessons</th>
                <th className="p-3">Quizzes</th>
                <th className="p-3">Avg score</th>
                <th className="p-3">Paths</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.email} className="border-t border-border">
                  <td className="p-3"><span className="font-medium">{row.name ?? row.email}</span><span className="ml-2 text-xs text-muted-foreground">{row.email}</span></td>
                  <td className="p-3">{row.completedCourses} done · {row.activeCourses} active</td>
                  <td className="p-3 tabular-nums">{row.lessonsCompleted}</td>
                  <td className="p-3 tabular-nums">{row.quizPasses}/{row.quizAttempts}</td>
                  <td className="p-3 tabular-nums">{row.averageScore ?? "—"}</td>
                  <td className="p-3 tabular-nums">{row.pathEnrollments}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
