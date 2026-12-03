import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { CourseForm } from "@/components/courses/course-form";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/authorization";
import { getCategories, parseStringArray } from "@/modules/courses/queries";

export const metadata = { title: "Edit course — Nazbeen Academy Admin" };

export default async function AdminEditCoursePage(props: PageProps<"/admin/courses/[id]/edit">) {
  await requirePermission("courses:manage", "/admin/courses");
  const { id } = await props.params;

  const [course, categories] = await Promise.all([
    db.course.findUnique({
      where: { id },
      select: {
        id: true, slug: true, title: true, shortDescription: true, fullDescription: true,
        categoryId: true, difficulty: true, access: true, estimatedDurationHours: true,
        thumbnailUrl: true, coverImageUrl: true, objectives: true, prerequisites: true,
        seoTitle: true, seoDescription: true,
      },
    }),
    getCategories(),
  ]);
  if (!course) notFound();

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader
        title={`Edit: ${course.title}`}
        description="Course metadata. Curriculum is managed on the Curriculum page; status transitions on the course page."
        crumbs={[
          { label: "Admin", href: "/admin" },
          { label: "Courses", href: "/admin/courses" },
          { label: "Edit" },
        ]}
      />
      <Card>
        <CardContent className="p-6">
          <CourseForm
            mode="edit"
            categories={categories.map((c) => ({ id: c.id, name: c.name }))}
            values={{
              id: course.id,
              title: course.title,
              slug: course.slug,
              shortDescription: course.shortDescription,
              fullDescription: course.fullDescription,
              categoryId: course.categoryId,
              difficulty: course.difficulty,
              access: course.access,
              estimatedDurationHours: course.estimatedDurationHours,
              thumbnailUrl: course.thumbnailUrl ?? "",
              coverImageUrl: course.coverImageUrl ?? "",
              objectives: parseStringArray(course.objectives).join("\n"),
              prerequisites: parseStringArray(course.prerequisites).join("\n"),
              seoTitle: course.seoTitle ?? "",
              seoDescription: course.seoDescription ?? "",
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
