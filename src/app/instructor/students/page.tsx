import Link from "next/link";
import { forbidden } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { hasMinimumRole } from "@/modules/auth/roles";
import { getInstructorCourses, getCourseStudents } from "@/modules/courses/queries";

export const metadata = { title: "Instructor students — Nazbeen Academy" };

/**
 * Students across the instructor's assigned courses — scoped strictly to
 * those courses (never other instructors' students, never admin-only fields).
 */
export default async function InstructorStudentsPage() {
  const user = await requireAuthenticatedUser("/instructor/students");
  const isAdmin = hasMinimumRole(user, "ADMIN");
  const courses = await getInstructorCourses(user.id);
  if (!isAdmin && courses.length === 0) {
    forbidden();
  }

  const courseIds = courses.map((c) => c.id);
  const studentRows = await Promise.all(
    courses.map(async (course) => ({
      course,
      students: await getCourseStudents(course.id, 1),
    })),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Students"
        description="Enrolled students and their real progress across your assigned courses."
        crumbs={[{ label: "Instructor", href: "/instructor" }, { label: "Students" }]}
      />
      {studentRows.map(({ course, students }) => (
        <section key={course.id} className="space-y-3" aria-label={`Students of ${course.title}`}>
          <h2 className="text-sm font-semibold text-foreground">
            {course.title}{" "}
            <Link href={`/instructor/courses/${course.id}/edit`} className="text-xs font-normal text-primary underline-offset-4 hover:underline">
              manage course
            </Link>
          </h2>
          {students.items.length === 0 ? (
            <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">No enrollments yet.</p>
          ) : (
            <ul className="space-y-2">
              {students.items.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">{row.user.name ?? row.user.email}</p>
                    <p className="text-xs text-muted-foreground">{row.user.email}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-secondary">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${row.progress}%` }} />
                      </div>
                      <span className="text-xs tabular-nums text-muted-foreground">{row.progress}%</span>
                    </div>
                    <Badge variant="secondary">{row.status}</Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
