import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/shared/page-header";
import { createCategoryAction } from "@/modules/live/admin-actions";
import { db } from "@/lib/db";

/** Admin: session categories (configurable). */
export default async function AdminLiveSettingsPage() {
  const categories = await db.liveSessionCategory.findMany({
    include: { _count: { select: { sessions: true } } },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Live learning settings"
        description="Session categories used across discovery, filters and the instructor editor."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Live Learning", href: "/admin/live" }, { label: "Settings" }]}
      />
      <ul className="space-y-2">
        {categories.map((category) => (
          <li key={category.id} className="flex items-center justify-between rounded-xl border border-border bg-surface p-3 text-sm">
            <span className="font-medium">{category.name} <span className="ml-1 font-mono text-xs text-muted-foreground">{category.slug}</span></span>
            <span className="text-xs text-muted-foreground">{category._count.sessions} session(s)</span>
          </li>
        ))}
      </ul>
      <form
        action={async (formData: FormData) => {
          "use server";
          await createCategoryAction({ slug: String(formData.get("slug") ?? ""), name: String(formData.get("name") ?? "") });
        }}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-4"
      >
        <div className="space-y-1">
          <Label htmlFor="category-slug">Slug</Label>
          <Input id="category-slug" name="slug" required className="font-mono" placeholder="new-category" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="category-name">Name</Label>
          <Input id="category-name" name="name" required placeholder="New Category" />
        </div>
        <Button type="submit" size="sm">Add category</Button>
      </form>
    </div>
  );
}
