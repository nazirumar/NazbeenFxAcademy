import Link from "next/link";
import { BookOpen, Plus } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listCoursesAdmin, getCategories } from "@/modules/courses/queries";
import { getCoursePathUsageMap } from "@/modules/courses/path-usage";
import { buildAdminCoursesQuery, parseCourseAdminFilters } from "@/modules/courses/admin-filters";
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
  const filters = parseCourseAdminFilters(searchParams);
  const [result, categories] = await Promise.all([
    listCoursesAdmin(filters),
    getCategories(),
  ]);
  const pathUsage = await getCoursePathUsageMap(result.items.map((c) => c.id));
  const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

  function pageLink(target: number): string {
    return buildAdminCoursesQuery(filters, target);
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
          <input id="courses-q" name="q" defaultValue={filters.q ?? ""} placeholder="Title or slug…" className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm" />
        </div>
        <div>
          <label htmlFor="courses-status" className="mb-1 block text-xs font-medium text-muted-foreground">Status</label>
          <select id="courses-status" name="status" defaultValue={filters.status ?? ""} className="h-9 rounded-md border border-border bg-background px-2 text-sm">
            <option value="">All</option>
            {["DRAFT", "IN_REVIEW", "PUBLISHED", "ARCHIVED"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="courses-category" className="mb-1 block text-xs font-medium text-muted-foreground">Category</label>
          <select id="courses-category" name="categoryId" defaultValue={filters.categoryId ?? ""} className="h-9 rounded-md border border-border bg-background px-2 text-sm">
            <option value="">All</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="courses-access" className="mb-1 block text-xs font-medium text-muted-foreground">Access</label>
          <select id="courses-access" name="access" defaultValue={filters.access ?? ""} className="h-9 rounded-md border border-border bg-background px-2 text-sm">
            <option value="">All</option>
            <option value="FREE">FREE</option>
            <option value="PREMIUM">PREMIUM</option>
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
                <TableHead>Learning paths</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.items.map((course) => {
                const refs = pathUsage.get(course.id) ?? [];
                return (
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
                    <TableCell className="text-xs text-muted-foreground">
                      {refs.length === 0 ? "—" : (
                        <div className="flex flex-col gap-0.5">
                          {refs.slice(0, 2).map((ref) => (
                            <Link key={ref.pathId} href={`/admin/learning/paths?id=${ref.pathId}`} className="text-primary underline-offset-4 hover:underline">
                              {ref.title}
                            </Link>
                          ))}
                          {refs.length > 2 ? <span>+{refs.length - 2} more</span> : null}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{dateFormatter.format(course.updatedAt)}</TableCell>
                    <TableCell>
                      <Button variant="outline" size="sm" asChild>
                        <Link href={`/admin/courses/${course.id}`}>Manage</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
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
