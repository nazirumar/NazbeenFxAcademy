import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";
import { getTeachingAnalytics } from "@/modules/instructors/analytics";
import { listAssignedCourses } from "@/modules/instructors/assignments";

export const metadata = { title: "Teaching analytics — Admin" };

export default async function AdminInstructorAnalyticsPage() {
  await requireMinimumRole("ADMIN", "/admin/instructors/analytics");
  const instructors = await db.instructorProfile.findMany({ include: { user: { select: { id: true, email: true, name: true, role: true, profile: { select: { displayName: true } } } } }, take: 20, orderBy: { updatedAt: "desc" } });
  const rows = await Promise.all(instructors.map(async (profile) => {
    const analytics = await getTeachingAnalytics({ ...profile.user, image: null, status: "ACTIVE", emailVerified: null, createdAt: new Date() } as never, 30).catch(() => null);
    const courses = await listAssignedCourses(profile.user.id).catch(() => []);
    return {
      name: profile.user.profile?.displayName ?? profile.user.name ?? profile.user.email,
      verified: profile.verified,
      courses: courses.length,
      activeStudents: analytics?.students.active ?? 0,
      completionRate: analytics?.students.completionRate ?? 0,
      gradedByMe: analytics?.assessments.gradedByMe ?? 0,
      questionsAnswered: analytics?.questions.answeredByMe ?? 0,
      feedbackAverage: analytics?.mentorship.feedbackAverage,
      feedbackCount: analytics?.mentorship.feedbackCount ?? 0,
    };
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Teaching analytics (30 days)"
        description="Instructor actions and student outcomes are reported separately. Pass rates and feedback are signals, never a teaching-quality score — trading profits, balances and volume are never used."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Instructors", href: "/admin/instructors" }, { label: "Analytics" }]}
      />
      {rows.length === 0 ? (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No instructors yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="p-3">Instructor</th>
                <th className="p-3">Courses</th>
                <th className="p-3">Active students</th>
                <th className="p-3">Completion rate</th>
                <th className="p-3">Graded</th>
                <th className="p-3">Answers</th>
                <th className="p-3">Feedback</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.name} className="border-t border-border">
                  <td className="p-3">{row.name}{row.verified ? " ✓" : ""}</td>
                  <td className="p-3 tabular-nums">{row.courses}</td>
                  <td className="p-3 tabular-nums">{row.activeStudents}</td>
                  <td className="p-3 tabular-nums">{row.completionRate}%</td>
                  <td className="p-3 tabular-nums">{row.gradedByMe}</td>
                  <td className="p-3 tabular-nums">{row.questionsAnswered}</td>
                  <td className="p-3 tabular-nums">{row.feedbackAverage !== null ? `${row.feedbackAverage} (${row.feedbackCount})` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
