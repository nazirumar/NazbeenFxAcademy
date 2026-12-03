import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { SettingEditor } from "@/components/admin/admin-controls";
import { requireMinimumRole } from "@/lib/authorization";
import { hasPermission } from "@/modules/auth/roles";
import { getSettings } from "@/modules/admin/platform";

export const metadata = { title: "Platform settings — Admin" };

export default async function AdminSettingsPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/settings");
  const result = await getSettings(admin);
  const canManage = hasPermission(admin, "settings:manage");
  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform settings"
        description="Safe, DB-backed application settings. Secrets and provider keys are NOT editable here — they stay in deployment configuration."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Settings" }]}
        actions={<Link href="/admin/platform-settings" className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs hover:text-primary hover:underline">Runtime config (read-only) →</Link>}
      />
      {!result.ok ? <div className="p-8 text-sm text-muted-foreground">{result.message}</div> : (
        <ul className="space-y-2">
          {result.data.map((setting) => (
            <li key={setting.key} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3 text-sm">
              <div>
                <p className="font-medium">{setting.label}</p>
                <p className="text-xs text-muted-foreground">{setting.description} · <span className="font-mono">{setting.key}</span> ({setting.valueType})</p>
              </div>
              {canManage ? <SettingEditor settingKey={setting.key} value={setting.value} valueType={setting.valueType} /> : (
                <span className="font-mono text-xs text-muted-foreground">{setting.key === "platform.maintenance_notice" ? (setting.value ? "set" : "empty") : setting.value}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {!canManage ? <p className="text-xs text-muted-foreground">settings:manage (SUPER_ADMIN) is required to edit — you have read-only access.</p> : null}
    </div>
  );
}
