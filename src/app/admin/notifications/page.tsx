import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { AnnouncementForm } from "@/components/admin/admin-controls";
import { requireMinimumRole } from "@/lib/authorization";
import { listNotificationsForAdmin } from "@/modules/admin/observability";

interface NotificationsPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

export const metadata = { title: "Notifications — Admin" };

export default async function AdminNotificationsPage({ searchParams }: NotificationsPageProps) {
  const admin = await requireMinimumRole("ADMIN", "/admin/notifications");
  const query = await searchParams;
  const page = Math.max(1, Number(query.page ?? "1") || 1);
  const email = (query.email ?? "") || undefined;
  const result = await listNotificationsForAdmin(admin, { page, email });
  if (!result.ok) return <div className="p-8 text-sm text-muted-foreground">{result.message}</div>;
  const { rows, total, pages, emailConfigured } = result.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notification management"
        description="In-app notification history and administrative announcements. Delivery truth: in-app records are the only guaranteed channel."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Notifications" }]}
      />
      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Send an announcement</h2>
        <div className="mt-3 max-w-xl"><AnnouncementForm emailConfigured={emailConfigured} /></div>
      </section>
      <p className="text-xs text-muted-foreground">
        {emailConfigured ? "Email transport configured (Resend) — in-app delivery is always recorded; email delivery claims follow the existing provider flow." : "Email transport NOT configured — email delivery is unavailable and is never claimed."}
      </p>
      <section aria-label="Notification history">
        <h2 className="text-sm font-semibold">History ({total})</h2>
        <div className="mt-2 overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr><th className="p-3">Title</th><th className="p-3">Recipient</th><th className="p-3">Type</th><th className="p-3">Read</th><th className="p-3">Created</th></tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="p-3">{row.title}<span className="block max-w-md truncate text-xs text-muted-foreground">{row.message}</span></td>
                  <td className="p-3 text-xs">{row.recipientEmail}</td>
                  <td className="p-3"><Badge variant="secondary" className="font-normal">{row.type.toLowerCase()}</Badge></td>
                  <td className="p-3 text-xs">{row.readAt ? "read" : "unread"}</td>
                  <td className="p-3 text-xs text-muted-foreground">{new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "short" }).format(row.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {pages > 1 ? (
        <nav aria-label="Pagination" className="flex flex-wrap gap-1.5 text-xs">
          {Array.from({ length: Math.min(pages, 10) }, (_, index) => index + 1).map((pageNumber) => (
            <a key={pageNumber} href={`/admin/notifications?page=${pageNumber}${email ? `&email=${encodeURIComponent(email)}` : ""}`} className={`rounded-md border border-border px-2.5 py-1.5 ${pageNumber === page ? "bg-primary/10 text-primary" : "bg-surface hover:text-primary"}`}>{pageNumber}</a>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
