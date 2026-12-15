import Link from "next/link";
import { notFound } from "next/navigation";
import { CmsNotConfigured } from "@/components/cms/cms-not-configured";
import { CmsPageEditor } from "@/components/cms/cms-controls";
import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { hasPermission } from "@/modules/auth/roles";
import { getCmsPage, isCmsEnabled } from "@/modules/cms/service";

export default async function AdminCmsDetailPage({ params }: PageProps<"/admin/cms/[key]">) {
  const admin = await requireMinimumRole("ADMIN", "/admin/cms");
  const { key } = await params;

  if (!(await isCmsEnabled())) {
    return (
      <div className="space-y-6">
        <PageHeader title="CMS page" crumbs={[{ label: "Admin", href: "/admin" }, { label: "CMS pages", href: "/admin/cms" }, { label: key }]} />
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
  const canManage = hasPermission(admin, "settings:manage");

  return (
    <div className="space-y-6">
      <PageHeader
        title={page.title}
        description={`Status: ${page.status} · ${page.blocks.length} block(s)`}
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "CMS pages", href: "/admin/cms" }, { label: page.key }]}
        actions={
          <Link href={`/admin/cms/${page.key}/preview`} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs hover:text-primary hover:underline">
            Preview →
          </Link>
        }
      />
      {canManage ? (
        <div className="rounded-xl border border-border bg-surface p-5">
          <CmsPageEditor
            pageKey={page.key}
            initialTitle={page.title}
            initialSeoTitle={page.seo.title ?? ""}
            initialSeoDescription={page.seo.description ?? ""}
            initialCanonicalPath={page.seo.canonicalPath ?? ""}
            initialOgImageAssetId={page.seo.ogImageAssetId ?? ""}
            initialNoIndex={page.seo.noIndex}
            initialBlocks={JSON.stringify(page.blocks, null, 2)}
            status={page.status}
          />
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">settings:manage (SUPER_ADMIN) is required to edit or publish — you have read-only access.</p>
      )}
    </div>
  );
}
