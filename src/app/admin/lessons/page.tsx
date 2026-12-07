import Link from "next/link";
import { FileText } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requirePermission } from "@/lib/authorization";
import { db } from "@/lib/db";

export const metadata = { title: "Lessons — Nazbeen Academy Admin" };

/**
 * Read-only lesson overview across every course. Authoring (create, edit,
 * reorder, publish, quizzes) lives in each course's curriculum builder, which
 * owns the module structure — this page links straight into it instead of
 * duplicating the editor.
 */
export default async function AdminLessonsPage() {
  await requirePermission("courses:manage", "/admin/lessons");

  const lessons = await db.lesson.findMany({
    orderBy: [{ course: { title: "asc" } }, { module: { order: "asc" } }, { order: "asc" }],
    select: {
      id: true,
      title: true,
      type: true,
      status: true,
      durationMinutes: true,
      course: { select: { id: true, title: true, slug: true, status: true } },
      module: { select: { title: true } },
    },
  });

  const published = lessons.filter((lesson) => lesson.status === "PUBLISHED").length;
  const drafts = lessons.length - published;
  const totalMinutes = lessons.reduce((sum, lesson) => sum + lesson.durationMinutes, 0);

  const byCourse = new Map<
    string,
    { course: (typeof lessons)[number]["course"]; rows: typeof lessons }
  >();
  for (const lesson of lessons) {
    const bucket = byCourse.get(lesson.course.id) ?? { course: lesson.course, rows: [] };
    bucket.rows.push(lesson);
    byCourse.set(lesson.course.id, bucket);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Lessons"
        description="Every lesson across the catalog, grouped by course. Lessons are created and published inside each course's curriculum builder, which also manages modules, reordering, prerequisites and quizzes."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Lessons" }]}
      />

      <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
        <Badge variant="secondary">{lessons.length} lesson(s)</Badge>
        <Badge variant="secondary">{published} published</Badge>
        <Badge variant="secondary">{drafts} draft</Badge>
        <Badge variant="secondary">{totalMinutes} total minutes</Badge>
      </div>

      {lessons.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No lessons yet"
          description="Create a course first, then add modules and lessons in its curriculum builder. Publishing a course requires at least one published module with published lessons."
          action={
            <Button asChild size="sm">
              <Link href="/admin/courses/new">Create a course</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {[...byCourse.values()].map(({ course, rows }) => (
            <Card key={course.id}>
              <CardContent className="space-y-3 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-foreground">{course.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {rows.length} lesson(s) ·{" "}
                      {rows.reduce((sum, lesson) => sum + lesson.durationMinutes, 0)} minutes
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={course.status === "PUBLISHED" ? "secondary" : "outline"}>
                      {course.status.toLowerCase().replace("_", " ")}
                    </Badge>
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/admin/courses/${course.id}/curriculum`}>Open curriculum</Link>
                    </Button>
                  </div>
                </div>
                <ul className="divide-y divide-border">
                  {rows.map((lesson) => (
                    <li
                      key={lesson.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                    >
                      <span className="min-w-0">
                        <span className="text-foreground">{lesson.title}</span>
                        <span className="ml-2 text-xs text-muted-foreground">
                          {lesson.module.title}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                        <Badge variant="outline" className="text-[10px]">
                          {lesson.type.toLowerCase()}
                        </Badge>
                        <span>{lesson.durationMinutes} min</span>
                        <Badge
                          variant={lesson.status === "PUBLISHED" ? "secondary" : "outline"}
                          className="text-[10px]"
                        >
                          {lesson.status.toLowerCase()}
                        </Badge>
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
