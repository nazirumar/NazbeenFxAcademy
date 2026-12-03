import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { CourseForm } from "@/components/courses/course-form";
import { getCategories } from "@/modules/courses/queries";
import { requirePermission } from "@/lib/authorization";

export const metadata = { title: "New course — Nazbeen Academy Admin" };

export default async function AdminNewCoursePage() {
  await requirePermission("courses:manage", "/admin/courses/new");
  const categories = await getCategories();

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader
        title="New course"
        description="Courses start as drafts. Publish from the course page once the curriculum has a published module with a published lesson."
        crumbs={[
          { label: "Admin", href: "/admin" },
          { label: "Courses", href: "/admin/courses" },
          { label: "New" },
        ]}
      />
      <Card>
        <CardContent className="p-6">
          <CourseForm
            mode="create"
            categories={categories.map((c) => ({ id: c.id, name: c.name }))}
            values={{
              title: "", slug: "", shortDescription: "", fullDescription: "",
              categoryId: categories[0]?.id ?? "", difficulty: "BEGINNER", access: "FREE",
              estimatedDurationHours: 0, thumbnailUrl: "", coverImageUrl: "",
              objectives: "", prerequisites: "", seoTitle: "", seoDescription: "",
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
