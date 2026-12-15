import { CmsNotConfigured } from "@/components/cms/cms-not-configured";
import { MediaRemoveButton, MediaUploadForm } from "@/components/cms/cms-controls";
import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { storageConfigured } from "@/lib/storage";
import { hasPermission } from "@/modules/auth/roles";
import { isCmsEnabled, listMediaAssets } from "@/modules/cms/service";

export const metadata = { title: "Media library — Admin" };

function formatBytes(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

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

  const result = await listMediaAssets(admin);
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

  return (
    <div className="space-y-6">
      {header}
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="rounded-xl border border-border">
          {result.data.length === 0 ? (
            <p className="px-4 py-8 text-sm text-muted-foreground">No media assets registered yet.</p>
          ) : (
            <ul>
              {result.data.map((asset) => (
                <li key={asset.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-3 last:border-b-0">
                  <div>
                    <p className="text-sm font-medium text-foreground">{asset.altText}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                      {asset.mimeType} · {formatBytes(asset.byteSize)} · {asset.provider}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">id: {asset.id}</p>
                  </div>
                  {canManage ? <MediaRemoveButton id={asset.id} /> : null}
                </li>
              ))}
            </ul>
          )}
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
