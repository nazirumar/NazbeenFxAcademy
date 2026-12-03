import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { hasPermission } from "@/modules/auth/roles";
import { getInstructorCourses } from "@/modules/courses/queries";

export const metadata = { title: "Instructor courses — Nazbeen Academy" };

export default async function InstructorCoursesPage() {
  const user = await requireAuthenticatedUser("/instructor/courses");
  const canCreate = hasPermission(user, "courses:manage");
  const courses = await getInstructorCourses(user.id);
  const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

  return (
    <div className="space-y-6">
      <PageHeader
        title="My courses"
        description="Courses you are assigned to. You manage curriculum, lessons and assessments; publication validation is enforced server-side."
        crumbs={[{ label: "Instructor", href: "/instructor" }, { label: "Courses" }]}
        actions={
          canCreate ? (
            <Button size="sm" asChild>
              <Link href="/instructor/courses/new"><Plus className="size-3.5" aria-hidden="true" /> New course</Link>
            </Button>
          ) : undefined
        }
      />
      {courses.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          No assigned courses yet.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3 font-medium">Course</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Lessons</th>
                <th className="px-4 py-3 font-medium">Students</th>
                <th className="px-4 py-3 font-medium">Updated</th>
                <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {courses.map((course) => (
                <tr key={course.id} className="border-b border-border/60 last:border-b-0">
                  <td className="px-4 py-3 font-medium text-foreground">{course.title}</td>
                  <td className="px-4 py-3"><Badge variant="secondary">{course.status}</Badge></td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">{course._count.lessons}</td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">{course._count.enrollments}</td>
                  <td className="px-4 py-3 text-muted-foreground">{dateFormatter.format(course.updatedAt)}</td>
                  <td className="px-4 py-3">
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/instructor/courses/${course.id}/edit`}>Manage</Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
