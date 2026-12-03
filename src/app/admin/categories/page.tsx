import { PageHeader } from "@/components/shared/page-header";
import { CategoryCreateForm } from "@/components/courses/category-create-form";
import { Card, CardContent } from "@/components/ui/card";
import { requireMinimumRole } from "@/lib/authorization";
import { getCategories } from "@/modules/courses/queries";

export const metadata = { title: "Categories — Nazbeen Academy Admin" };

export default async function AdminCategoriesPage() {
  await requireMinimumRole("ADMIN", "/admin/categories");
  const categories = await getCategories();
  const counts = await Promise.all(
    categories.map(async (c) => ({
      slug: c.slug,
      courses: await (await import("@/lib/db")).db.course.count({ where: { categoryId: c.id } }),
    })),
  );
  const countBySlug = new Map(counts.map((c) => [c.slug, c.courses]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Categories"
        description="The managed taxonomy for the course engine. Categories are seeded with the platform defaults; new ones can be added here."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Categories" }]}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="rounded-xl border border-border">
          <ul>
            {categories.map((category) => (
              <li key={category.id} className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-3 last:border-b-0">
                <div>
                  <p className="text-sm font-medium text-foreground">{category.name}</p>
                  {category.description ? <p className="mt-0.5 text-xs text-muted-foreground">{category.description}</p> : null}
                </div>
                <span className="text-xs text-muted-foreground">{countBySlug.get(category.slug) ?? 0} courses</span>
              </li>
            ))}
          </ul>
        </div>
        <Card className="h-fit">
          <CardContent className="p-5">
            <h2 className="text-sm font-semibold text-foreground">New category</h2>
            <div className="mt-3">
              <CategoryCreateForm />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
