import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { WebhookRetryForm } from "@/components/billing/webhook-retry-form";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";

export const metadata = { title: "Webhook events — Nazbeen Academy Admin" };

const STATUS_STYLES: Record<string, string> = {
  PROCESSED: "bg-success/15 text-success ring-1 ring-success/30",
  RECEIVED: "bg-warning/15 text-warning ring-1 ring-warning/30",
  FAILED: "bg-destructive/15 text-destructive ring-1 ring-destructive/30",
  SKIPPED: "bg-muted text-muted-foreground",
};

export default async function AdminWebhooksPage() {
  await requireMinimumRole("ADMIN", "/admin/webhooks");
  const events = await db.webhookEvent.findMany({
    orderBy: { receivedAt: "desc" },
    take: 50,
    select: {
      id: true, eventType: true, reference: true, status: true, error: true,
      attempts: true, receivedAt: true, processedAt: true, signatureValid: true,
    },
  });
  const dateTimeFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Webhook events"
        description="Every verified delivery, persisted before processing. Duplicate deliveries (same payload hash) are skipped; FAILED events can be retried."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Webhooks" }]}
      />
      {events.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            No webhook events yet. Configure the webhook URL in the Paystack dashboard (see docs/payments.md).
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3 font-medium">Received</th>
                <th className="px-4 py-3 font-medium">Event</th>
                <th className="px-4 py-3 font-medium">Reference</th>
                <th className="px-4 py-3 font-medium">Attempts</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Error</th>
                <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id} className="border-b border-border/60 last:border-b-0">
                  <td className="px-4 py-3 text-muted-foreground">{dateTimeFormatter.format(event.receivedAt)}</td>
                  <td className="px-4 py-3 text-foreground">{event.eventType}</td>
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{event.reference ?? "—"}</td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">{event.attempts}</td>
                  <td className="px-4 py-3"><Badge variant="secondary" className={STATUS_STYLES[event.status] ?? ""}>{event.status}</Badge></td>
                  <td className="px-4 py-3 max-w-64 truncate text-xs text-muted-foreground" title={event.error ?? undefined}>{event.error ?? "—"}</td>
                  <td className="px-4 py-3">
                    {event.status === "FAILED" ? <WebhookRetryForm eventId={event.id} /> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
