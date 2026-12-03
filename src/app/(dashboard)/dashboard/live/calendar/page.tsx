import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { deriveSessionState } from "@/modules/live/lifecycle";
import { dateKeyInZone } from "@/modules/live/time";

interface CalendarPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

/**
 * Lightweight month calendar + agenda — no calendar libraries. Sessions are
 * bucketed by date key in the academy's display timezone (UTC for the grid)
 * with honest empty weeks. Every event links to the session page.
 */
export default async function LiveCalendarPage({ searchParams }: CalendarPageProps) {
  const user = await requireAuthenticatedUser("/dashboard/live/calendar");
  const query = await searchParams;
  const now = new Date();
  const year = Number(query.year ?? now.getUTCFullYear()) || now.getUTCFullYear();
  const month = Math.min(12, Math.max(1, Number(query.month ?? now.getUTCMonth() + 1) || now.getUTCMonth() + 1));
  const monthStart = new Date(Date.UTC(year, month - 1, 1));
  const monthEnd = new Date(Date.UTC(year, month, 1));

  const sessions = await db.liveSession.findMany({
    where: { status: { in: ["PUBLISHED", "SCHEDULED", "LIVE", "COMPLETED", "POSTPONED"] }, startsAt: { gte: monthStart, lt: monthEnd } },
    orderBy: { startsAt: "asc" },
    select: { id: true, slug: true, title: true, type: true, startsAt: true, endsAt: true, status: true, timezone: true, joinWindowMinutes: true },
    take: 200,
  });

  const byDay = new Map<string, typeof sessions>();
  for (const session of sessions) {
    const key = dateKeyInZone(session.startsAt, "UTC");
    const list = byDay.get(key) ?? [];
    list.push(session);
    byDay.set(key, list);
  }

  const firstWeekday = (monthStart.getUTCDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];
  const prev = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
  const next = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
  const todayKey = dateKeyInZone(now, "UTC");
  void user;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Session calendar"
        description="Month view of the live learning schedule (grid shown in UTC; each session shows its own timezone)."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Live Learning", href: "/dashboard/live" }, { label: "Calendar" }]}
      />

      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">
          {monthStart.toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" })}
        </h2>
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm" aria-label="Previous month">
            <Link href={`/dashboard/live/calendar?year=${prev.year}&month=${prev.month}`}><ChevronLeft className="size-4" aria-hidden /> Prev</Link>
          </Button>
          <Button asChild variant="outline" size="sm" aria-label="Next month">
            <Link href={`/dashboard/live/calendar?year=${next.year}&month=${next.month}`}>Next <ChevronRight className="size-4" aria-hidden /></Link>
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border">
        <div className="grid grid-cols-7 border-b border-border bg-secondary/40 text-center text-xs font-medium text-muted-foreground">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
            <div key={day} className="p-2">{day}</div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((day, index) => {
            const key = day ? `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` : "";
            const daySessions = day ? byDay.get(key) ?? [] : [];
            return (
              <div key={index} className={`min-h-20 border-b border-r border-border p-1.5 text-xs last:border-r-0 ${key === todayKey ? "bg-primary/5" : ""}`}>
                {day ? <span className="text-muted-foreground">{day}</span> : null}
                <div className="mt-1 space-y-1">
                  {daySessions.map((session) => {
                    const state = deriveSessionState(session, now);
                    return (
                      <Link
                        key={session.id}
                        href={`/dashboard/live/${session.slug}`}
                        className={`block truncate rounded px-1.5 py-1 ${state.effective === "LIVE" ? "bg-primary/15 text-primary" : state.effective === "CANCELLED" || state.effective === "POSTPONED" ? "bg-destructive/10 text-destructive" : "bg-secondary text-foreground"}`}
                        title={session.title}
                      >
                        {String(session.startsAt.getUTCHours()).padStart(2, "0")}:{String(session.startsAt.getUTCMinutes()).padStart(2, "0")} {session.title}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <section aria-label="Agenda for this month" className="space-y-2">
        <h3 className="text-base font-semibold">Agenda</h3>
        {sessions.length === 0 ? (
          <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">
            No sessions in {monthStart.toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" })} yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {sessions.map((session) => (
              <li key={session.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
                <Link href={`/dashboard/live/${session.slug}`} className="font-medium hover:text-primary hover:underline">{session.title}</Link>
                <span className="text-muted-foreground">
                  {new Intl.DateTimeFormat("en", { timeZone: session.timezone, dateStyle: "medium", timeStyle: "short" }).format(session.startsAt)} ({session.timezone})
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
