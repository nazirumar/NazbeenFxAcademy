import Link from "next/link";
import { Video } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { LiveSessionCard } from "@/components/live/live-session-card";
import { EmptyState } from "@/components/shared/empty-state";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { runDueReminders } from "@/modules/live/reminders";
import { listPublicSessions } from "@/modules/live/sessions";
import { db } from "@/lib/db";
import { deriveSessionState } from "@/modules/live/lifecycle";

interface LiveOverviewProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

/**
 * Live learning overview — opportunistic reminder sweep runs here (cheap,
 * bounded, idempotent) so reminders deliver even without an external cron.
 */
export default async function LiveOverviewPage({ searchParams }: LiveOverviewProps) {
  const user = await requireAuthenticatedUser("/dashboard/live");
  // Fire the bounded sweep; failures never break the page.
  await runDueReminders(new Date(), 20).catch(() => undefined);

  const query = await searchParams;
  const [{ items: upcoming }, featured, liveCandidates] = await Promise.all([
    listPublicSessions({ page: Number(query.page ?? "1") || 1 }),
    listPublicSessions({ featured: true, page: 1 }),
    db.liveSession.findMany({
      where: { status: { in: ["PUBLISHED", "SCHEDULED"] }, startsAt: { lte: new Date() }, endsAt: { gte: new Date() } },
      select: { id: true, slug: true, title: true, startsAt: true, endsAt: true, joinWindowMinutes: true, status: true },
      take: 20,
    }),
  ]);

  // Sessions effectively live right now (time-window derived).
  const liveNow = liveCandidates
    .filter((session) => deriveSessionState(session, new Date()).effective === "LIVE");

  const myRegistrations = await db.liveSessionRegistration.findMany({
    where: { userId: user.id, status: { in: ["REGISTERED", "WAITLISTED"] } },
    include: { session: { select: { slug: true, title: true, startsAt: true, endsAt: true, status: true, timezone: true, joinWindowMinutes: true } } },
    orderBy: { registeredAt: "desc" },
    take: 6,
  });
  const myUpcoming = myRegistrations
    .filter((row) => deriveSessionState(row.session, new Date()).effective !== "COMPLETED" && row.session.status !== "CANCELLED");

  return (
    <div className="space-y-8">
      <PageHeader
        title="Live learning"
        description="Live classes, webinars, workshops and Q&A sessions. Register, get reminders, join securely, and catch up with replays."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Live Learning" }]}
      />

      {liveNow.length > 0 ? (
        <section className="space-y-3" aria-label="Live now">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-primary">
            <Video className="size-5" aria-hidden /> Live now
          </h2>
          <div className="rounded-xl border border-primary/50 bg-primary/5 p-4">
            {liveNow.map((session) => (
              <div key={session.id} className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold">
                    <Link href={`/dashboard/live/${session.slug}`} className="hover:underline">{session.title}</Link>
                  </p>
                  <p className="text-sm text-muted-foreground">The join window is open — join from the session page.</p>
                </div>
                <Link href={`/dashboard/live/${session.slug}`} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
                  Open session
                </Link>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {myUpcoming.length > 0 ? (
        <section className="space-y-3" aria-label="Your upcoming sessions">
          <h2 className="text-lg font-semibold">Your upcoming sessions</h2>
          <ul className="space-y-2">
            {myUpcoming.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
                <Link href={`/dashboard/live/${row.session.slug}`} className="font-medium hover:text-primary hover:underline">{row.session.title}</Link>
                <span className="text-muted-foreground">
                  {row.status === "WAITLISTED" ? "Waitlisted · " : ""}
                  {new Intl.DateTimeFormat("en", { timeZone: row.session.timezone, dateStyle: "medium", timeStyle: "short" }).format(row.session.startsAt)}
                </span>
              </li>
            ))}
          </ul>
          <Link href="/dashboard/live/my-sessions" className="text-sm text-primary underline-offset-4 hover:underline">
            All my sessions →
          </Link>
        </section>
      ) : null}

      {featured.items.length > 0 ? (
        <section className="space-y-3" aria-label="Featured sessions">
          <h2 className="text-lg font-semibold">Featured by the academy</h2>
          <div className="grid gap-3 lg:grid-cols-2">
            {featured.items.map((session) => (
              <LiveSessionCard key={session.id} session={session} timezone="UTC" />
            ))}
          </div>
        </section>
      ) : null}

      <section className="space-y-3" aria-label="Upcoming sessions">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Upcoming sessions</h2>
          <Link href="/dashboard/live/sessions" className="text-sm text-primary underline-offset-4 hover:underline">Browse all →</Link>
        </div>
        {upcoming.length === 0 ? (
          <EmptyState
            icon={Video}
            title="No sessions scheduled yet"
            description="When instructors publish live classes, webinars or Q&A sessions, they appear here with registration."
            note="Nothing is simulated — the list fills as real sessions are published."
          />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {upcoming.map((session) => (
              <LiveSessionCard key={session.id} session={session} timezone="UTC" />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
