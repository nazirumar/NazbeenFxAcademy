import Link from "next/link";
import { TicketX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { deriveSessionState } from "@/modules/live/lifecycle";

/** Registered + waitlisted sessions (the student's plan for live learning). */
export default async function MySessionsPage() {
  const user = await requireAuthenticatedUser("/dashboard/live/my-sessions");
  const registrations = await db.liveSessionRegistration.findMany({
    where: { userId: user.id, status: { in: ["REGISTERED", "WAITLISTED"] } },
    include: { session: { select: { slug: true, title: true, type: true, startsAt: true, endsAt: true, status: true, timezone: true, joinWindowMinutes: true } } },
    orderBy: { registeredAt: "desc" },
    take: 100,
  });
  const upcoming = registrations.filter((row) => deriveSessionState(row.session, new Date()).effective !== "COMPLETED");
  const past = registrations.filter((row) => deriveSessionState(row.session, new Date()).effective === "COMPLETED");

  return (
    <div className="space-y-8">
      <PageHeader
        title="My sessions"
        description="Everything you are registered or waitlisted for. Cancelling a registration frees the seat for waitlisted students."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Live Learning", href: "/dashboard/live" }, { label: "My Sessions" }]}
      />

      <section className="space-y-3" aria-label="Upcoming registrations">
        <h2 className="text-lg font-semibold">Upcoming</h2>
        {upcoming.length === 0 ? (
          <EmptyState icon={TicketX} title="No upcoming registrations" description="Browse the session list and register — reminders arrive automatically." />
        ) : (
          <ul className="space-y-2">
            {upcoming.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-4 text-sm">
                <div>
                  <Link href={`/dashboard/live/${row.session.slug}`} className="font-medium hover:text-primary hover:underline">{row.session.title}</Link>
                  {row.session.status === "CANCELLED" ? <Badge variant="destructive" className="ml-2">Cancelled</Badge> : row.session.status === "POSTPONED" ? <Badge variant="destructive" className="ml-2">Postponed</Badge> : null}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {new Intl.DateTimeFormat("en", { timeZone: row.session.timezone, dateStyle: "full", timeStyle: "short" }).format(row.session.startsAt)} ({row.session.timezone})
                  </p>
                </div>
                {row.status === "WAITLISTED" ? (
                  <Badge variant="secondary">Waitlisted{row.waitlistPosition ? ` — position ${row.waitlistPosition}` : ""}</Badge>
                ) : (
                  <Badge>Registered</Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {past.length > 0 ? (
        <section className="space-y-3" aria-label="Past registrations">
          <h2 className="text-lg font-semibold">Past</h2>
          <ul className="space-y-2">
            {past.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
                <Link href={`/dashboard/live/${row.session.slug}`} className="font-medium hover:text-primary hover:underline">{row.session.title}</Link>
                <span className="text-xs text-muted-foreground">
                  {new Intl.DateTimeFormat("en", { timeZone: row.session.timezone, dateStyle: "medium" }).format(row.session.startsAt)} · {row.status.toLowerCase()}
                </span>
              </li>
            ))}
          </ul>
          <Link href="/dashboard/live/attended" className="text-sm text-primary underline-offset-4 hover:underline">Attendance record →</Link>
        </section>
      ) : null}
    </div>
  );
}
