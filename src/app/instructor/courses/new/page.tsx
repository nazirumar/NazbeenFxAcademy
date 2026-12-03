import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { CourseForm } from "@/components/courses/course-form";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getCategories } from "@/modules/courses/queries";

export const metadata = { title: "New course — Nazbeen Academy Instructor" };

export default async function InstructorNewCoursePage() {
  await requireAuthenticatedUser("/instructor/courses/new");
  const categories = await getCategories();

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader
        title="Create a course"
        description="You are assigned automatically as the instructor. Courses start as drafts and publish once the curriculum validates."
        crumbs={[{ label: "Instructor", href: "/instructor" }, { label: "Courses", href: "/instructor/courses" }, { label: "New" }]}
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
