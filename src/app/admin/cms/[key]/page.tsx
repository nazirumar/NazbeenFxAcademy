import Link from "next/link";
import { notFound } from "next/navigation";
import { CmsNotConfigured } from "@/components/cms/cms-not-configured";
import { CmsPageEditor, RestoreRevisionButton } from "@/components/cms/cms-controls";
import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { hasPermission } from "@/modules/auth/roles";
import { getCmsPage, isCmsEnabled, listCmsPageRevisions, listMediaAssets } from "@/modules/cms/service";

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

  const [result, revisionsResult, mediaResult] = await Promise.all([
    getCmsPage(admin, key),
    listCmsPageRevisions(admin, key),
    listMediaAssets(admin),
  ]);
  if (!result.ok) {
    if (result.code === "NOT_FOUND") notFound();
    return <p className="text-sm text-muted-foreground">{result.message}</p>;
  }
  const page = result.data;
  const revisions = revisionsResult.ok ? revisionsResult.data : [];
  const mediaAssets = mediaResult.ok ? mediaResult.data.map((a) => ({ id: a.id, altText: a.altText })) : [];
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
            mediaAssets={mediaAssets}
          />
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">settings:manage (SUPER_ADMIN) is required to edit or publish — you have read-only access.</p>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-foreground">Revision history</h2>
        <div className="rounded-xl border border-border">
          {revisions.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">No revisions recorded yet.</p>
          ) : (
            <ul>
              {revisions.map((rev) => (
                <li key={rev.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-3 last:border-b-0">
                  <div>
                    <p className="text-sm text-foreground">{rev.note ?? "Revision"}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {rev.actorEmail ?? "Unknown actor"} · {rev.status}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <p className="text-xs text-muted-foreground">{rev.createdAt.toLocaleString("en-US", { timeZone: "UTC" })} UTC</p>
                    {canManage ? <RestoreRevisionButton pageKey={page.key} revisionId={rev.id} /> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
