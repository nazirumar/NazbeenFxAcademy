import Link from "next/link";
import { BookOpen, Plus } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listCoursesAdmin } from "@/modules/courses/queries";
import { requirePermission } from "@/lib/authorization";

export const metadata = { title: "Courses — Nazbeen Academy Admin" };

function statusClass(status: string): string {
  switch (status) {
    case "PUBLISHED": return "bg-success/15 text-success ring-1 ring-success/30";
    case "IN_REVIEW": return "bg-warning/15 text-warning ring-1 ring-warning/30";
    case "ARCHIVED": return "bg-muted text-muted-foreground";
    default: return "";
  }
}

export default async function AdminCoursesPage(props: PageProps<"/admin/courses">) {
  await requirePermission("courses:manage", "/admin/courses");
  const searchParams = await props.searchParams;
  const q = typeof searchParams.q === "string" ? searchParams.q.slice(0, 80) : undefined;
  const status = typeof searchParams.status === "string" ? searchParams.status : undefined;
  const page = Math.max(1, Number(searchParams.page ?? "1") || 1);
  const result = await listCoursesAdmin({ q, status, page });
  const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

  function pageLink(target: number): string {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    params.set("page", String(target));
    return `/admin/courses?${params.toString()}`;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Courses"
        description={`${result.total} course${result.total === 1 ? "" : "s"} in the engine. Publishing requires a published module with a published lesson.`}
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Courses" }]}
        actions={
          <Button size="sm" asChild>
            <Link href="/admin/courses/new"><Plus className="size-3.5" aria-hidden="true" /> New course</Link>
          </Button>
        }
      />

      <form className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4" role="search">
        <div className="min-w-48 flex-1">
          <label htmlFor="courses-q" className="mb-1 block text-xs font-medium text-muted-foreground">Search</label>
          <input id="courses-q" name="q" defaultValue={q ?? ""} placeholder="Title or slug…" className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm" />
        </div>
        <div>
          <label htmlFor="courses-status" className="mb-1 block text-xs font-medium text-muted-foreground">Status</label>
          <select id="courses-status" name="status" defaultValue={status ?? ""} className="h-9 rounded-md border border-border bg-background px-2 text-sm">
            <option value="">All</option>
            {["DRAFT", "IN_REVIEW", "PUBLISHED", "ARCHIVED"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <Button type="submit" size="sm">Apply</Button>
      </form>

      {result.items.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          <BookOpen className="mx-auto mb-2 size-6" aria-hidden="true" />
          No courses match. Create the first one.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Access</TableHead>
                <TableHead>Lessons</TableHead>
                <TableHead>Students</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.items.map((course) => (
                <TableRow key={course.id}>
                  <TableCell className="text-sm font-medium text-foreground">
                    {course.title}
                    {course.isSample ? <span className="ml-2 text-[10px] text-warning">demo</span> : null}
                    <span className="ml-1 font-mono text-[10px] text-muted-foreground">/{course.slug}</span>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{course.category.name}</TableCell>
                  <TableCell><Badge variant="secondary" className={statusClass(course.status)}>{course.status}</Badge></TableCell>
                  <TableCell className="text-xs text-muted-foreground">{course.access}</TableCell>
                  <TableCell className="text-xs tabular-nums text-muted-foreground">{course._count.lessons}</TableCell>
                  <TableCell className="text-xs tabular-nums text-muted-foreground">{course._count.enrollments}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{dateFormatter.format(course.updatedAt)}</TableCell>
                  <TableCell>
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/admin/courses/${course.id}`}>Manage</Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {result.totalPages > 1 ? (
        <nav className="flex items-center justify-between" aria-label="Pagination">
          {result.page > 1 ? <Button variant="outline" size="sm" asChild><Link href={pageLink(result.page - 1)}>Previous</Link></Button> : <span />}
          <span className="text-xs text-muted-foreground">Page {result.page} of {result.totalPages}</span>
          {result.page < result.totalPages ? <Button variant="outline" size="sm" asChild><Link href={pageLink(result.page + 1)}>Next</Link></Button> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
