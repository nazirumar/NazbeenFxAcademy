import { PageHeader } from "@/components/shared/page-header";
import { ProviderForm, type ProviderRow } from "@/components/live/admin-controls";
import { db } from "@/lib/db";

/** Admin: meeting providers — allowlists drive link validation + embedding. */
export default async function AdminProvidersPage() {
  const providers = await db.liveSessionProvider.findMany({
    include: { _count: { select: { sessions: true } } },
    orderBy: { name: "asc" },
  });
  const rows: ProviderRow[] = providers.map((provider) => ({
    id: provider.id,
    slug: provider.slug,
    name: provider.name,
    kind: provider.kind,
    allowedDomains: provider.allowedDomains,
    enabled: provider.enabled,
    sessionCount: provider._count.sessions,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Meeting providers"
        description="EXTERNAL_LINK is the implemented driver (validated https links on approved domains). EMBEDDED providers may render in-page. API drivers require credentials and stay honestly disabled until configured."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Live Learning", href: "/admin/live" }, { label: "Providers" }]}
      />
      {rows.map((row) => (
        <section key={row.id} className="rounded-xl border border-border bg-surface p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-semibold">
              {row.name} <span className="ml-1 font-mono text-xs text-muted-foreground">{row.slug}</span>
            </p>
            <span className="text-xs text-muted-foreground">
              {row.kind.replaceAll("_", " ").toLowerCase()} · {row.enabled ? "enabled" : "disabled"} · {row.sessionCount} session(s)
            </span>
          </div>
          <ProviderForm provider={row} />
        </section>
      ))}
      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="mb-3 text-sm font-semibold">Add provider</h2>
        <ProviderForm provider={null} />
      </section>
    </div>
  );
}
