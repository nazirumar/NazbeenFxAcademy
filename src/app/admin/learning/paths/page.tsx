import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/shared/page-header";
import { PathStatusButtons, StageManager } from "@/components/learning/admin-controls";
import { requireMinimumRole } from "@/lib/authorization";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";

interface AdminPathsPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

/** Admin path manager: list + selected path editor (stages, items, lifecycle). */
export default async function AdminLearningPathsPage({ searchParams }: AdminPathsPageProps) {
  await requireMinimumRole("ADMIN", "/admin/learning");
  const query = await searchParams;
  const paths = await db.learningPath.findMany({
    include: { stages: { include: { items: { select: { id: true } } } }, enrollments: { select: { id: true } } },
    orderBy: { order: "asc" },
    take: 50,
  });
  const selectedId = query.id ?? paths[0]?.id ?? null;
  const selected = selectedId
    ? await db.learningPath.findUnique({
        where: { id: selectedId },
        include: {
          stages: { orderBy: { order: "asc" }, include: { items: { orderBy: { order: "asc" }, include: { course: { select: { title: true } }, lesson: { select: { title: true } }, quiz: { select: { title: true } } } } } },
        },
      })
    : null;
  const enrollmentCount = selectedId ? await db.learningPathEnrollment.count({ where: { pathId: selectedId } }) : 0;
  const [courses, lessons, quizzes] = selectedId
    ? await Promise.all([
        db.course.findMany({
          select: { id: true, title: true, slug: true, status: true, category: { select: { name: true } } },
          orderBy: { title: "asc" },
          take: 100,
        }),
        db.lesson.findMany({
          select: { id: true, title: true, course: { select: { title: true } } },
          orderBy: { title: "asc" },
          take: 200,
        }),
        db.quiz.findMany({
          select: { id: true, title: true, published: true },
          orderBy: { title: "asc" },
          take: 200,
        }),
      ])
    : [[], [], []];
  const usedCourseIds = new Set(
    selected?.stages.flatMap((stage) => stage.items.filter((item) => item.courseId).map((item) => item.courseId!)) ?? [],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Learning paths"
        description="Create structured paths with ordered stages. Progress is computed from source records, so edits never destroy student progress; publishing bumps a revision counter and is audited."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Learning", href: "/admin/learning" }, { label: "Paths" }]}
      />

      <nav aria-label="Paths" className="flex flex-wrap gap-2">
        {paths.map((path) => (
          <Button asChild key={path.id} size="sm" variant={path.id === selectedId ? "default" : "outline"}>
            <Link href={`/admin/learning/paths?id=${path.id}`}>
              {path.title} {path.published ? "· published" : "· draft"}
            </Link>
          </Button>
        ))}
      </nav>

      <section aria-label="Create or update path" className="rounded-xl border border-border bg-surface p-4">
        <form
          action={async (formData: FormData) => {
            "use server";
            const { upsertPathAction } = await import("@/modules/learning/admin-actions");
            await requireMinimumRole("ADMIN", "/admin/learning");
            const id = String(formData.get("id") ?? "") || undefined;
            const result = await upsertPathAction({
              ...(id ? { id } : {}),
              title: String(formData.get("title") ?? ""),
              slug: String(formData.get("slug") ?? ""),
              description: String(formData.get("description") ?? ""),
            });
            if (!result.ok) throw new Error(result.error.message);
            revalidatePath("/admin/learning/paths");
          }}
          className="grid gap-3 sm:grid-cols-3"
        >
          <input type="hidden" name="id" value={selected?.id ?? ""} />
          <div className="space-y-1">
            <Label htmlFor="path-title">Title</Label>
            <Input id="path-title" name="title" defaultValue={selected?.title ?? ""} required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="path-slug">Slug</Label>
            <Input id="path-slug" name="slug" defaultValue={selected?.slug ?? ""} required className="font-mono" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="path-description">Description</Label>
            <Input id="path-description" name="description" defaultValue={selected?.description ?? ""} required />
          </div>
          <div className="sm:col-span-3">
            <Button type="submit" size="sm">{selected ? "Save path" : "Create path"}</Button>
          </div>
        </form>
        {selected ? (
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <PathStatusButtons pathId={selected.id} published={selected.published} />
            <Badge variant="secondary" className="font-normal">{enrollmentCount} enrollment(s) · revision {selected.publishedRevision}</Badge>
          </div>
        ) : null}
      </section>

      {selected ? <StageManager
        pathId={selected.id}
        stages={selected.stages.map((stage) => ({
          id: stage.id,
          title: stage.title,
          order: stage.order,
          items: stage.items.map((item) => ({
            id: item.id,
            kind: item.kind,
            title: item.title ?? item.course?.title ?? item.lesson?.title ?? item.quiz?.title ?? "Item",
            isRequired: item.isRequired,
            estimatedMinutes: item.estimatedMinutes,
          })),
        }))}
        courses={courses}
        lessons={lessons}
        quizzes={quizzes}
        usedCourseIds={Array.from(usedCourseIds)}
      /> : null}
    </div>
  );
}
