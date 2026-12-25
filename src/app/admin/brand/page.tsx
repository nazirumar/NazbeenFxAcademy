import { PageHeader } from "@/components/shared/page-header";
import { BrandManager } from "@/components/admin/brand-manager";
import { requireMinimumRole } from "@/lib/authorization";
import { hasPermission } from "@/modules/auth/roles";
import { getSettingValue } from "@/modules/admin/platform";
import { BRAND_KEYS } from "@/modules/brand/config";
import { isCmsEnabled, listMediaAssets } from "@/modules/cms/service";

export const metadata = { title: "Brand — Admin" };

export default async function AdminBrandPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/brand");
  const canManage = hasPermission(admin, "settings:manage");
  const keys = Object.values(BRAND_KEYS);
  const [valuesEntries, mediaResult, cmsEnabled] = await Promise.all([
    Promise.all(keys.map(async (key) => [key, (await getSettingValue(key).catch(() => "")) ?? ""] as const)),
    isCmsEnabled().then((enabled) => (enabled ? listMediaAssets(admin) : null)).catch(() => null),
    isCmsEnabled().catch(() => false),
  ]);
  const values = Object.fromEntries(valuesEntries);
  const assets = mediaResult?.ok
    ? mediaResult.data.map((a) => ({ id: a.id, altText: a.altText, mimeType: a.mimeType }))
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Brand manager"
        description="Manage global identity, logos, safe theme tokens, contact and social links. Values are stored in existing platform settings and served with safe fallbacks."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Brand" }]}
      />
      {!canManage ? (
        <p className="text-sm text-muted-foreground">settings:manage (SUPER_ADMIN) is required to change brand settings.</p>
      ) : (
        <>
          {!cmsEnabled ? (
            <p className="rounded-lg border border-border bg-surface px-4 py-3 text-xs text-muted-foreground">
              CMS/media is not enabled on this deployment, so logo/OG asset pickers may be empty. You can still save text, theme tokens, and social/contact settings safely.
            </p>
          ) : null}
          <BrandManager initial={values} assets={assets} />
        </>
      )}
    </div>
  );
}
