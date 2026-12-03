import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/authorization";
import { getCourseStudents } from "@/modules/courses/queries";

export const metadata = { title: "Course students — Nazbeen Academy Admin" };

export default async function AdminCourseStudentsPage(props: PageProps<"/admin/courses/[id]/students">) {
  await requirePermission("students:manage", "/admin/courses");
  const { id } = await props.params;
  const searchParams = await props.searchParams;
  const page = Math.max(1, Number(searchParams.page ?? "1") || 1);

  const course = await db.course.findUnique({ where: { id }, select: { id: true, title: true } });
  if (!course) notFound();

  const result = await getCourseStudents(id, page);
  const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Students: ${course.title}`}
        description={`${result.total} enrollment${result.total === 1 ? "" : "s"} — progress reflects each student's real completion records.`}
        crumbs={[
          { label: "Admin", href: "/admin" },
          { label: "Courses", href: "/admin/courses" },
          { label: "Students" },
        ]}
      />
      {result.items.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          No enrollments yet.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Progress</TableHead>
                <TableHead>Enrolled</TableHead>
                <TableHead>Completed</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.items.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="text-sm font-medium text-foreground">
                    {row.user.name ?? row.user.email}
                    <span className="ml-2 text-xs text-muted-foreground">{row.user.email}</span>
                  </TableCell>
                  <TableCell><Badge variant="secondary">{row.status}</Badge></TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-secondary">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${row.progress}%` }} />
                      </div>
                      <span className="text-xs tabular-nums text-muted-foreground">{row.progress}%</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{dateFormatter.format(row.enrolledAt)}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{row.completedAt ? dateFormatter.format(row.completedAt) : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {result.totalPages > 1 ? (
        <nav className="flex items-center justify-between" aria-label="Pagination">
          {result.page > 1 ? <Button variant="outline" size="sm" asChild disabled><a href={`/admin/courses/${id}/students?page=${result.page - 1}`}>Previous</a></Button> : <span />}
          <span className="text-xs text-muted-foreground">Page {result.page} of {result.totalPages}</span>
          {result.page < result.totalPages ? <Button variant="outline" size="sm" asChild><a href={`/admin/courses/${id}/students?page=${result.page + 1}`}>Next</a></Button> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
