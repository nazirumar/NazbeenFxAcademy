import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { FlagEditor, CreateFlagForm } from "@/components/admin/admin-controls";
import { requireMinimumRole } from "@/lib/authorization";
import { hasPermission } from "@/modules/auth/roles";
import { listFlags } from "@/modules/admin/platform";

export const metadata = { title: "Feature flags — Admin" };

export default async function AdminFeatureFlagsPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/feature-flags");
  const result = await listFlags(admin);
  const canManage = hasPermission(admin, "flags:manage");
  return (
    <div className="space-y-6">
      <PageHeader
        title="Feature flags"
        description="Server-side evaluation only — protected functionality checks flags on the server; a frontend flag state is never a security control. Enabling a disabled flag requires typing CONFIRM."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Feature flags" }]}
      />
      {!result.ok ? <div className="p-8 text-sm text-muted-foreground">{result.message}</div> : (
        <div className="space-y-4">
          {canManage ? <CreateFlagForm /> : null}
          {result.data.length === 0 ? (
            <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">
              No flags exist yet. {canManage ? "Create one above — it starts disabled until the code path that reads it is ready." : "A superuser can create one."}
            </p>
          ) : (
            <ul className="space-y-2">
              {result.data.map((flag) => (
                <li key={flag.key} className="rounded-xl border border-border bg-surface p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs">{flag.key}</span>
                      {flag.description ? <p className="text-xs text-muted-foreground">{flag.description}</p> : null}
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        targeting: {flag.roles.length === 0 ? "everyone" : flag.roles.map((role) => role.toLowerCase()).join(", ")}
                        {flag.updatedAt.getTime() > 0 ? ` · updated ${new Intl.DateTimeFormat("en", { dateStyle: "short" }).format(flag.updatedAt)}` : ""}
                      </p>
                    </div>
                    <Badge variant={flag.enabled ? "default" : "outline"} className="font-normal">{flag.enabled ? "enabled" : "disabled"}</Badge>
                  </div>
                  {canManage ? <div className="mt-2"><FlagEditor flagKey={flag.key} enabled={flag.enabled} roles={flag.roles} /></div> : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {!canManage ? <p className="text-xs text-muted-foreground">flags:manage (SUPER_ADMIN) is required to edit flags — you have read-only access.</p> : null}
    </div>
  );
}
