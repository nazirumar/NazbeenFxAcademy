import Link from "next/link";
import { notFound } from "next/navigation";
import { CmsBlockRenderer } from "@/components/cms/cms-blocks";
import { HomeCmsRenderer } from "@/components/cms/home-cms";
import { CmsNotConfigured } from "@/components/cms/cms-not-configured";
import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { getCmsPage, isCmsEnabled } from "@/modules/cms/service";

export const metadata = { title: "CMS preview — Admin" };

/** Admins can preview drafts and in-review content; the public cannot. */
export default async function AdminCmsPreviewPage({
  params,
  searchParams,
}: PageProps<"/admin/cms/[key]/preview"> & { searchParams: Promise<{ viewport?: string }> }) {
  const admin = await requireMinimumRole("ADMIN", "/admin/cms");
  const { key } = await params;
  const { viewport } = await searchParams;
  const mobile = viewport === "mobile";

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
        description={`Status: ${page.status}. This preview is admin-only; it renders the saved CMS content (save draft first to preview edits).`}
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "CMS pages", href: "/admin/cms" }, { label: "Preview" }]}
        actions={
          <div className="flex gap-2">
            <Link href={`/admin/cms/${page.key}/preview?viewport=desktop`} className={`rounded-lg border px-3 py-1.5 text-xs ${!mobile ? "border-primary text-primary" : "border-border bg-surface hover:text-primary"}`}>Desktop</Link>
            <Link href={`/admin/cms/${page.key}/preview?viewport=mobile`} className={`rounded-lg border px-3 py-1.5 text-xs ${mobile ? "border-primary text-primary" : "border-border bg-surface hover:text-primary"}`}>Mobile</Link>
            <Link href={`/admin/cms/${page.key}`} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs hover:text-primary hover:underline">Back to editor</Link>
          </div>
        }
      />
      <div className={`mx-auto rounded-xl border border-border bg-background ${mobile ? "max-w-[390px]" : "w-full max-w-5xl"}`}>
        <div className={mobile ? "p-3" : "p-6 sm:p-10"}>
          {page.key === "home" ? <HomeCmsRenderer blocks={page.blocks} /> : <CmsBlockRenderer blocks={page.blocks} />}
        </div>
      </div>
    </div>
  );
}
