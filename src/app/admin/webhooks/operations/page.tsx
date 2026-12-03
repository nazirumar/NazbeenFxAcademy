import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { hasPermission } from "@/modules/auth/roles";
import { db } from "@/lib/db";

export const metadata = { title: "Webhook operations — Admin" };

export default async function AdminWebhookOperationsPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/webhooks/operations");
  if (!hasPermission(admin, "payments:operations")) {
    return <div className="p-8 text-sm text-muted-foreground">payments:operations permission required.</div>;
  }
  const [statusGroups, events] = await Promise.all([
    db.webhookEvent.groupBy({ by: ["status"], _count: { id: true } }),
    db.webhookEvent.findMany({
      select: { id: true, eventType: true, reference: true, status: true, attempts: true, error: true, receivedAt: true, processedAt: true, payloadHash: true },
      orderBy: { receivedAt: "desc" },
      take: 50,
    }),
  ]);
  const count = (status: string) => statusGroups.find((row) => row.status === status)?._count.id ?? 0;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Webhook operations"
        description="Provider event monitor over the Phase 05 webhook pipeline (signature-verified, idempotent via payload hash). Raw payloads are never rendered — only safe metadata."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Webhooks", href: "/admin/webhooks" }, { label: "Operations" }]}
      />
      <div className="grid gap-3 sm:grid-cols-4">
        {["RECEIVED", "PROCESSED", "SKIPPED", "FAILED"].map((status) => (
          <div key={status} className="rounded-xl border border-border bg-surface p-3 text-sm">
            <p className="text-lg font-semibold tabular-nums">{count(status)}</p>
            <p className="text-xs text-muted-foreground">{status.toLowerCase()}</p>
          </div>
        ))}
      </div>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr><th className="p-3">Event</th><th className="p-3">Reference</th><th className="p-3">Status</th><th className="p-3">Attempts</th><th className="p-3">Received</th><th className="p-3">Processed</th></tr>
          </thead>
          <tbody>
            {events.map((event) => (
              <tr key={event.id} className="border-t border-border">
                <td className="p-3 font-mono text-xs">{event.eventType}</td>
                <td className="p-3 font-mono text-xs">{event.reference ?? "—"}</td>
                <td className="p-3"><Badge variant={event.status === "PROCESSED" ? "default" : event.status === "FAILED" ? "destructive" : "secondary"} className="font-normal">{event.status.toLowerCase()}</Badge></td>
                <td className="p-3 tabular-nums">{event.attempts}</td>
                <td className="p-3 text-xs text-muted-foreground">{new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "short" }).format(event.receivedAt)}</td>
                <td className="p-3 text-xs text-muted-foreground">{event.processedAt ? new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "short" }).format(event.processedAt) : "—"}{event.error ? ` · ${event.error.slice(0, 60)}` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Failure categories come from the stored safe error summary; payloads and provider secrets are never displayed.</p>
    </div>
  );
}
