import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { AssignInstructorForm, AssignmentRowControls } from "@/components/instructors/admin-controls";
import { requireMinimumRole } from "@/lib/authorization";
import { assignmentHistory } from "@/modules/instructors/assignments";
import { db } from "@/lib/db";

export const metadata = { title: "Course assignments — Admin" };

export default async function AdminAssignmentsPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/instructors/assignments");
  const [history, courses, instructors] = await Promise.all([
    assignmentHistory(admin),
    db.course.findMany({ select: { id: true, title: true }, orderBy: { title: "asc" }, take: 100 }),
    db.user.findMany({ where: { role: { in: ["INSTRUCTOR", "MENTOR", "MODERATOR", "ADMIN"] } }, select: { id: true, email: true, name: true }, orderBy: { email: "asc" }, take: 100 }),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Course assignments"
        description="Assign instructors with scoped permissions. Instructors can never change pricing, payments, roles, or each other's assignments — all checks are server-side."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Instructors", href: "/admin/instructors" }, { label: "Assignments" }]}
      />
      <section aria-label="New assignment" className="rounded-xl border border-border bg-surface p-4">
        <h2 className="mb-3 text-sm font-semibold">Assign an instructor</h2>
        <AssignInstructorForm courses={courses} instructors={instructors.map((instructor) => ({ id: instructor.id, label: instructor.name ?? instructor.email }))} />
      </section>
      {history.ok && history.data.length > 0 ? (
        <section aria-label="Assignment history">
          <h2 className="text-sm font-semibold">History</h2>
          <ul className="mt-2 space-y-2">
            {history.data.map((assignment) => (
              <li key={assignment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
                <div>
                  <span className="font-medium">{assignment.instructorName}</span>
                  <span className="text-muted-foreground"> · {assignment.courseTitle}</span>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <Badge variant="secondary" className="font-normal">{assignment.role.toLowerCase()}</Badge>
                    <Badge variant={assignment.status === "ACTIVE" ? "default" : "outline"} className="font-normal">{assignment.status.toLowerCase()}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {assignment.permissions ? `${assignment.permissions.length} scoped` : "role defaults"} · assigned {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(assignment.assignedAt)}{assignment.assignedByName ? ` by ${assignment.assignedByName}` : ""}
                    </span>
                  </div>
                </div>
                <AssignmentRowControls assignmentId={assignment.id} status={assignment.status} />
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No assignments yet.</p>
      )}
    </div>
  );
}
