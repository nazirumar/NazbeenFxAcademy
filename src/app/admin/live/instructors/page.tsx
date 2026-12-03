import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { db } from "@/lib/db";

/** Admin: instructor roster with real workload counts. */
export default async function AdminInstructorsPage() {
  const instructors = await db.user.findMany({
    where: { role: { in: ["INSTRUCTOR", "MODERATOR", "ADMIN", "SUPER_ADMIN", "MENTOR"] } },
    select: {
      id: true, name: true, email: true, role: true,
      liveSessionsCreated: { select: { id: true, status: true } },
      liveInstructorAssignments: { select: { id: true } },
    },
    orderBy: { name: "asc" },
    take: 200,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Instructors"
        description="Everyone eligible to run live sessions, with real workload counts."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Live Learning", href: "/admin/live" }, { label: "Instructors" }]}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        {instructors.map((instructor) => (
          <Card key={instructor.id}>
            <CardContent className="p-4">
              <p className="text-sm font-semibold">{instructor.name ?? instructor.email}</p>
              <p className="text-xs text-muted-foreground">{instructor.role}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                {instructor.liveSessionsCreated.length} created · {instructor.liveInstructorAssignments.length} assigned (co-instructor)
              </p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
