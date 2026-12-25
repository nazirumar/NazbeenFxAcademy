import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { getCommunicationDashboard } from "@/modules/communications/service";

export const metadata = { title: "Communications — Admin" };

export default async function AdminCommunicationsPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/communications");
  const result = await getCommunicationDashboard(admin);
  if (!result.ok) return <div className="p-8 text-sm text-muted-foreground">{result.message}</div>;
  const data = result.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Communications center"
        description="Email templates, automated events, announcements, and delivery logs. Delivery truth: SENT means the provider accepted the message; never claimed as delivered without provider confirmation."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Communications" }]}
      />

      <div className="flex flex-wrap gap-2">
        <Link className="rounded-md border border-border bg-surface px-3 py-2 text-sm hover:text-primary" href="/admin/communications/email-templates">Email templates</Link>
        <Link className="rounded-md border border-border bg-surface px-3 py-2 text-sm hover:text-primary" href="/admin/communications/announcements">Announcements</Link>
        <Link className="rounded-md border border-border bg-surface px-3 py-2 text-sm hover:text-primary" href="/admin/notifications">Notification history</Link>
      </div>

      <p className="text-xs text-muted-foreground">
        {data.emailConfigured
          ? "Email transport is configured. Provider acceptance is logged as SENT; final inbox delivery is not guaranteed."
          : "Email transport is NOT configured. All email sends are honestly reported as undelivered; in-app notifications still work."}
      </p>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Emails sent (accepted)" value={data.emailByStatus.SENT ?? 0} />
        <StatCard label="Emails failed" value={data.emailByStatus.FAILED ?? 0} />
        <StatCard label="Emails skipped" value={data.emailByStatus.SKIPPED ?? 0} />
        <StatCard label="Announcements published" value={data.announcementsByStatus.PUBLISHED ?? 0} />
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Recent email messages</h2>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr><th className="p-3">Event</th><th className="p-3">Template</th><th className="p-3">Recipient</th><th className="p-3">Provider</th><th className="p-3">Status</th><th className="p-3">Created</th></tr>
            </thead>
            <tbody>
              {data.recentMessages.length === 0 ? (
                <tr><td className="p-4 text-xs text-muted-foreground" colSpan={6}>No templated emails recorded yet.</td></tr>
              ) : data.recentMessages.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="p-3 text-xs">{row.eventKey}</td>
                  <td className="p-3 text-xs">{row.templateKey ?? "—"}</td>
                  <td className="p-3 text-xs">{row.toEmail}</td>
                  <td className="p-3 text-xs">{row.provider}</td>
                  <td className="p-3"><Badge variant="secondary" className="font-normal">{row.status.toLowerCase()}</Badge></td>
                  <td className="p-3 text-xs text-muted-foreground">{new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "short" }).format(row.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Recent announcements</h2>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr><th className="p-3">Title</th><th className="p-3">Audience</th><th className="p-3">Status</th><th className="p-3">Deliveries</th><th className="p-3">Created</th></tr>
            </thead>
            <tbody>
              {data.recentAnnouncements.length === 0 ? (
                <tr><td className="p-4 text-xs text-muted-foreground" colSpan={5}>No announcements yet.</td></tr>
              ) : data.recentAnnouncements.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="p-3">{row.title}</td>
                  <td className="p-3 text-xs">{row.audience}</td>
                  <td className="p-3"><Badge variant="secondary" className="font-normal">{row.status.toLowerCase()}</Badge></td>
                  <td className="p-3 text-xs">{row._count.deliveries}</td>
                  <td className="p-3 text-xs text-muted-foreground">{new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "short" }).format(row.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </div>
  );
}
