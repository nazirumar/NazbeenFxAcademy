import Link from "next/link";
import { notFound } from "next/navigation";
import { CmsBlockRenderer } from "@/components/cms/cms-blocks";
import { CmsNotConfigured } from "@/components/cms/cms-not-configured";
import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { getCmsPage, isCmsEnabled } from "@/modules/cms/service";

export const metadata = { title: "CMS preview — Admin" };

/** Admins can preview drafts and in-review content; the public cannot. */
export default async function AdminCmsPreviewPage({ params }: PageProps<"/admin/cms/[key]/preview">) {
  const admin = await requireMinimumRole("ADMIN", "/admin/cms");
  const { key } = await params;

  if (!(await isCmsEnabled())) {
    return (
      <div className="space-y-6">
        <PageHeader title="CMS preview" crumbs={[{ label: "Admin", href: "/admin" }, { label: "CMS pages", href: "/admin/cms" }]} />
        <CmsNotConfigured />
      </div>
    );
  }

  const result = await getCmsPage(admin, key);
  if (!result.ok) {
    if (result.code === "NOT_FOUND") notFound();
    return <p className="text-sm text-muted-foreground">{result.message}</p>;
  }
  const page = result.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Preview: ${page.title}`}
        description={`Status: ${page.status}. This preview is admin-only; the public sees published pages only.`}
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "CMS pages", href: "/admin/cms" }, { label: "Preview" }]}
        actions={
          <Link href={`/admin/cms/${page.key}`} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs hover:text-primary hover:underline">
            Back to editor
          </Link>
        }
      />
      <div className="mx-auto w-full max-w-4xl rounded-xl border border-border bg-background p-6 sm:p-10">
        <CmsBlockRenderer blocks={page.blocks} />
      </div>
    </div>
  );
}
