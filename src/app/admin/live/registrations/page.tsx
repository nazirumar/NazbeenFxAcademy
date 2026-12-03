import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { PromoteWaitlistButton } from "@/components/live/admin-controls";
import { db } from "@/lib/db";

/** Admin: recent registrations with waitlist promotion per session. */
export default async function AdminRegistrationsPage() {
  const [recent, waitlists] = await Promise.all([
    db.liveSessionRegistration.findMany({
      include: { user: { select: { name: true, email: true } }, session: { select: { slug: true, title: true } } },
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
    db.liveSessionRegistration.groupBy({ by: ["sessionId"], where: { status: "WAITLISTED" }, _count: { id: true } }),
  ]);
  const waitlistSessions = await db.liveSession.findMany({
    where: { id: { in: waitlists.map((row) => row.sessionId) } },
    select: { id: true, title: true },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Registrations"
        description="Most recent registration activity across all sessions."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Live Learning", href: "/admin/live" }, { label: "Registrations" }]}
      />

      {waitlistSessions.length > 0 ? (
        <section aria-label="Waitlists" className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">Active waitlists</h2>
          <ul className="mt-2 space-y-2">
            {waitlistSessions.map((session) => (
              <li key={session.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>{session.title} — {waitlists.find((row) => row.sessionId === session.id)?._count.id ?? 0} waiting</span>
                <PromoteWaitlistButton sessionId={session.id} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <ul className="space-y-2">
        {recent.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
            <div>
              <span className="font-medium">{row.user.name ?? row.user.email}</span>
              <span className="ml-2 text-xs text-muted-foreground">
                <Link href={`/dashboard/live/${row.session.slug}`} className="hover:underline">{row.session.title}</Link>
              </span>
            </div>
            <span className="text-xs text-muted-foreground">
              {row.status.toLowerCase()}
              {row.waitlistPosition ? ` (#${row.waitlistPosition})` : ""} · {new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "short" }).format(row.updatedAt)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
