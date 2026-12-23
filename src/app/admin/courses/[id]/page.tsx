import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil, LayoutList, Users, Archive } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatusActions } from "@/components/courses/status-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/authorization";
import { getCoursePublishChecklist } from "@/modules/courses/service";
import { getCoursePathUsage, summarizePathUsage } from "@/modules/courses/path-usage";

export const metadata = { title: "Course detail — Nazbeen Academy Admin" };

export default async function AdminCourseDetailPage(props: PageProps<"/admin/courses/[id]">) {
  await requirePermission("courses:manage", "/admin/courses");
  const { id } = await props.params;

  const course = await db.course.findUnique({
    where: { id },
    select: {
      id: true, slug: true, title: true, shortDescription: true, status: true, access: true,
      difficulty: true, estimatedDurationHours: true, isSample: true,
      category: { select: { name: true } },
      _count: { select: { modules: true, lessons: true, enrollments: true, quizzes: true, revisions: true } },
      instructors: { select: { user: { select: { name: true, email: true } } } },
    },
  });
  if (!course) notFound();
  const [checklistResult, pathRefs] = await Promise.all([
    getCoursePublishChecklist(course.id),
    getCoursePathUsage(course.id),
  ]);
  const checklist = checklistResult.ok ? checklistResult.data : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={course.title}
        description={`${course.shortDescription}`}
        crumbs={[
          { label: "Admin", href: "/admin" },
          { label: "Courses", href: "/admin/courses" },
          { label: course.title },
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link href={`/admin/courses/${course.id}/edit`}><Pencil className="size-3.5" aria-hidden="true" /> Details</Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href={`/admin/courses/${course.id}/curriculum`}><LayoutList className="size-3.5" aria-hidden="true" /> Curriculum</Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href={`/admin/courses/${course.id}/students`}><Users className="size-3.5" aria-hidden="true" /> Students</Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="p-5">
            <h2 className="text-sm font-semibold text-foreground">Overview</h2>
            <dl className="mt-3 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
              <dt className="text-muted-foreground">Slug</dt>
              <dd className="font-mono text-xs text-foreground">/{course.slug}</dd>
              <dt className="text-muted-foreground">Status</dt>
              <dd><Badge variant="secondary">{course.status}</Badge></dd>
              <dt className="text-muted-foreground">Category</dt>
              <dd className="text-foreground">{course.category.name}</dd>
              <dt className="text-muted-foreground">Access</dt>
              <dd className="text-foreground">{course.access}</dd>
              <dt className="text-muted-foreground">Difficulty</dt>
              <dd className="text-foreground">{course.difficulty}</dd>
              <dt className="text-muted-foreground">Instructors</dt>
              <dd className="text-foreground">
                {course.instructors.length === 0
                  ? "none assigned — manage in Admin → Instructors"
                  : course.instructors.map((i) => i.user.name ?? i.user.email).join(", ")}
              </dd>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <h2 className="text-sm font-semibold text-foreground">Engine stats</h2>
            <dl className="mt-3 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
              <dt className="text-muted-foreground">Modules</dt><dd className="text-foreground">{course._count.modules}</dd>
              <dt className="text-muted-foreground">Lessons</dt><dd className="text-foreground">{course._count.lessons}</dd>
              <dt className="text-muted-foreground">Assessments</dt><dd className="text-foreground">{course._count.quizzes}</dd>
              <dt className="text-muted-foreground">Enrollments</dt><dd className="text-foreground">{course._count.enrollments}</dd>
              <dt className="text-muted-foreground">Published revisions</dt><dd className="text-foreground">{course._count.revisions}</dd>
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">
              Publishing snapshots the curriculum (ContentRevision) — later edits never reinterpret
              historical progress or attempt records.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-5">
          <h2 className="text-sm font-semibold text-foreground">Publication workflow</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Draft → In review → Published. Every transition is validated server-side and audited; publishing snapshots the curriculum revision.
          </p>
          <div className="mt-3">
            <StatusActions courseId={course.id} status={course.status} checklist={checklist} />
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
            <Archive className="size-3.5" aria-hidden="true" />
            Archiving keeps existing enrollments and progress readable while hiding the course from the catalog.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">Learning paths</h2>
            <span className="text-xs text-muted-foreground">{summarizePathUsage(pathRefs)}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Paths reference this course by ID — no course content is duplicated. Edit sequencing in the path manager.
          </p>
          {pathRefs.length === 0 ? (
            <p className="mt-3 rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground">
              This course is not part of a learning path yet. Add it as a COURSE item in Admin → Learning → Paths.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {pathRefs.map((ref) => (
                <li key={ref.pathId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">{ref.title}</p>
                    <p className="text-xs text-muted-foreground">{ref.detail}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="font-normal">{ref.published ? "published" : "draft"}</Badge>
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/admin/learning/paths?id=${ref.pathId}`}>Manage path</Link>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
