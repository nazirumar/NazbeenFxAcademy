import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { AnnouncementEditor, type AnnouncementValues } from "@/components/communications/announcement-editor";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";
import { emailConfigured } from "@/lib/email";

export const metadata = { title: "Announcements — Admin" };

interface PageProps {
  searchParams: Promise<{ id?: string }>;
}

const emptyAnnouncement: AnnouncementValues = {
  title: "",
  message: "",
  audience: "ALL",
  audienceRef: "",
  publishInApp: true,
  sendEmail: false,
  scheduledAt: "",
  status: "DRAFT",
};

export default async function AdminAnnouncementsPage({ searchParams }: PageProps) {
  await requireMinimumRole("ADMIN", "/admin/communications/announcements");
  const { id } = await searchParams;
  const [rows, selected] = await Promise.all([
    db.announcement.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { _count: { select: { deliveries: true } } },
    }),
    id
      ? db.announcement.findUnique({ where: { id } })
      : Promise.resolve(null),
  ]);
  const editorValues: AnnouncementValues = selected
    ? {
        id: selected.id,
        title: selected.title,
        message: selected.message,
        audience: selected.audience,
        audienceRef: selected.audienceRef ?? "",
        publishInApp: selected.publishInApp,
        sendEmail: selected.sendEmail,
        scheduledAt: selected.scheduledAt ? selected.scheduledAt.toISOString() : "",
        status: selected.status,
      }
    : emptyAnnouncement;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Announcements"
        description="Drafts, scheduled broadcasts and delivery records. Publishing requires explicit confirmation and is rate-limited."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Communications", href: "/admin/communications" }, { label: "Announcements" }]}
      />

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Announcements ({rows.length})</h2>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr><th className="p-3">Title</th><th className="p-3">Audience</th><th className="p-3">Channels</th><th className="p-3">Status</th><th className="p-3">Deliveries</th></tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td className="p-4 text-xs text-muted-foreground" colSpan={5}>No announcements yet.</td></tr>
              ) : rows.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="p-3"><Link className="hover:text-primary" href={`/admin/communications/announcements?id=${row.id}`}>{row.title}</Link></td>
                  <td className="p-3 text-xs">{row.audience}</td>
                  <td className="p-3 text-xs">{[row.publishInApp ? "in-app" : null, row.sendEmail ? "email" : null].filter(Boolean).join(", ")}</td>
                  <td className="p-3"><Badge variant="secondary" className="font-normal">{row.status.toLowerCase()}</Badge></td>
                  <td className="p-3 text-xs">{row._count.deliveries}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <AnnouncementEditor key={editorValues.id ?? "new"} values={editorValues} emailConfigured={emailConfigured()} />
    </div>
  );
}
