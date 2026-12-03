import Link from "next/link";
import { Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { deriveSessionState } from "@/modules/live/lifecycle";
import { runDueReminders } from "@/modules/live/reminders";

const STATUS_STYLES: Record<string, string> = {
  DRAFT: "text-muted-foreground",
  PUBLISHED: "text-foreground",
  SCHEDULED: "text-muted-foreground",
  LIVE: "text-primary font-semibold",
  COMPLETED: "text-muted-foreground",
  CANCELLED: "text-destructive",
  POSTPONED: "text-destructive",
};

/** Instructor workspace — sessions the instructor created or is assigned to. */
export default async function InstructorLivePage() {
  const user = await requireAuthenticatedUser("/instructor/live");
  // Opportunistic reminder sweep (idempotent, bounded) — instructors visiting
  // the workspace also keep reminders flowing on deployments without cron.
  await runDueReminders(new Date(), 20).catch(() => undefined);

  const sessions = await db.liveSession.findMany({
    where: {
      OR: [{ createdById: user.id }, { instructors: { some: { userId: user.id } } }],
      status: { not: "DRAFT" },
    },
    include: {
      _count: { select: { registrations: { where: { status: { in: ["REGISTERED", "WAITLISTED", "ATTENDED", "ABSENT"] } } } } },
    },
    orderBy: { startsAt: "asc" },
    take: 100,
  });
  // Include own drafts in the workspace list.
  const drafts = await db.liveSession.findMany({
    where: { status: "DRAFT", OR: [{ createdById: user.id }, { instructors: { some: { userId: user.id } } }] },
    include: { _count: { select: { registrations: true } } },
    orderBy: { createdAt: "desc" },
  });
  const now = new Date();
  const liveNow = sessions.filter((session) => deriveSessionState(session, now).effective === "LIVE");
  const upcoming = sessions.filter((session) => ["PUBLISHED", "SCHEDULED"].includes(session.status) && session.startsAt.getTime() > now.getTime());
  const completed = sessions.filter((session) => deriveSessionState(session, now).effective === "COMPLETED");
  const all = [...drafts, ...sessions].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());

  return (
    <div className="space-y-8">
      <PageHeader
        title="Instructor — live sessions"
        description="Create, schedule and run live classes, webinars and workshops. You manage only sessions you created or are assigned to."
        crumbs={[{ label: "Instructor" }, { label: "Live" }]}
      />
      <div className="flex justify-end">
        <Button asChild size="sm">
          <Link href="/instructor/live/new">Create session</Link>
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Live now", value: liveNow.length },
          { label: "Upcoming", value: upcoming.length },
          { label: "Completed", value: completed.length },
          { label: "Drafts", value: drafts.length },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="p-4">
              <p className="text-2xl font-semibold tabular-nums">{stat.value}</p>
              <p className="text-xs text-muted-foreground">{stat.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {all.length === 0 ? (
        <EmptyState
          icon={Video}
          title="No sessions yet"
          description="Create your first session — it starts as a draft and stays invisible to students until you publish it."
          note="Real registration and attendance data only."
        />
      ) : (
        <ul className="space-y-2">
          {all.map((session) => {
            const state = deriveSessionState(session, now);
            return (
              <li key={session.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-4 text-sm">
                <div>
                  <Link href={`/instructor/live/${session.id}`} className="font-medium hover:text-primary hover:underline">{session.title}</Link>
                  {session.status === "DRAFT" ? <span className="ml-2 text-xs text-muted-foreground">(draft)</span> : null}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {new Intl.DateTimeFormat("en", { timeZone: session.timezone, dateStyle: "medium", timeStyle: "short" }).format(session.startsAt)} ({session.timezone})

                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-muted-foreground">{session._count.registrations} registrant(s)</span>
                  <span className={`text-xs font-medium ${STATUS_STYLES[state.effective] ?? ""}`}>{state.effective}</span>
                  <Button asChild size="sm" variant="outline"><Link href={`/instructor/live/${session.id}`}>Manage</Link></Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
