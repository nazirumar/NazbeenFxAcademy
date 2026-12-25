import { CmsNotConfigured } from "@/components/cms/cms-not-configured";
import { MediaLibraryManager, MediaUploadForm } from "@/components/cms/cms-controls";
import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { storageConfigured } from "@/lib/storage";
import { hasPermission } from "@/modules/auth/roles";
import { isCmsEnabled, listMediaAssetReferenceCounts, listMediaAssets } from "@/modules/cms/service";

export const metadata = { title: "Media library — Admin" };

export default async function AdminMediaPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/media");
  const header = (
    <PageHeader
      title="Media library"
      description="Images stored through the private storage adapter. Bytes are served only through ownership-checked routes, never from public/."
      crumbs={[{ label: "Admin", href: "/admin" }, { label: "Media library" }]}
    />
  );

  if (!(await isCmsEnabled())) {
    return (
      <div className="space-y-6">
        {header}
        <CmsNotConfigured />
      </div>
    );
  }

  const [result, refsResult] = await Promise.all([listMediaAssets(admin), listMediaAssetReferenceCounts(admin)]);
  if (!result.ok) {
    return (
      <div className="space-y-6">
        {header}
        <p className="text-sm text-muted-foreground">{result.message}</p>
      </div>
    );
  }

  const canManage = hasPermission(admin, "settings:manage");
  const uploadReady = storageConfigured();
  const refs = refsResult.ok ? refsResult.data : {};

  return (
    <div className="space-y-6">
      {header}
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="rounded-xl border border-border">
          <MediaLibraryManager assets={result.data} canManage={canManage} referenceCounts={refs} />
        </div>
        {canManage ? (
          <div className="h-fit rounded-xl border border-border bg-surface p-5">
            <h2 className="text-sm font-semibold text-foreground">Upload image</h2>
            <div className="mt-3">
              {uploadReady ? (
                <MediaUploadForm />
              ) : (
                <p className="text-xs text-muted-foreground">Private storage is not configured on this deployment — uploads are unavailable.</p>
              )}
            </div>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">settings:manage (SUPER_ADMIN) is required to upload or remove media — you have read-only access.</p>
        )}
      </div>
    </div>
  );
}
