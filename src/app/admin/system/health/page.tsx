import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { hasPermission } from "@/modules/auth/roles";
import { getSystemHealth } from "@/modules/admin/observability";

export const metadata = { title: "System health — Admin" };

const STATUS_VARIANT: Record<string, "default" | "destructive" | "secondary" | "outline"> = {
  HEALTHY: "default",
  DEGRADED: "secondary",
  UNAVAILABLE: "destructive",
  NOT_CONFIGURED: "outline",
  UNKNOWN: "outline",
};

export default async function AdminSystemHealthPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/system/health");
  const result = await getSystemHealth(admin);
  if (!result.ok) return <div className="p-8 text-sm text-muted-foreground">{result.message}</div>;
  const { components, version, uptimeSeconds, checkedAt } = result.data;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Operational health"
        description={`Version ${version} · uptime ${Math.floor(uptimeSeconds / 3600)}h ${Math.floor((uptimeSeconds % 3600) / 60)}m · checked ${new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "medium" }).format(new Date(checkedAt))}. Every status below is actually checked — unconfigured services say so; no credentials, hostnames or raw errors are exposed.`}
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "System", href: "/admin" }, { label: "Health" }]}
      />
      <ul className="space-y-2">
        {components.map((component) => (
          <li key={component.name} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
            <div>
              <span className="font-medium">{component.name}</span>
              <p className="text-xs text-muted-foreground">{component.detail}{component.latencyMs !== undefined ? ` · ${component.latencyMs}ms` : ""}</p>
            </div>
            <Badge variant={STATUS_VARIANT[component.status] ?? "outline"} className="font-normal">{component.status}</Badge>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        Public liveness probe: <a href="/api/health" className="text-primary underline">/api/health</a> (status booleans only, no auth, no internals).
        This page is the admin readiness view. {hasPermission(admin, "health:view") ? "" : ""}
      </p>
    </div>
  );
}
