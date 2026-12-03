import { CalendarDays, Flame } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getStudyCalendar } from "@/modules/learning/streaks";
import { db } from "@/lib/db";

/** Streak calendar — qualifying days only, computed in the student's timezone. */
export default async function StreaksPage() {
  const user = await requireAuthenticatedUser("/dashboard/learning/streaks");
  const preference = await db.userPreference.findUnique({ where: { userId: user.id }, select: { timezone: true } });
  const calendar = await getStudyCalendar(user.id, 84);
  const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: calendar.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const last84 = new Set(calendar.calendar);
  const cells: { key: string; active: boolean }[] = [];
  const now = new Date();
  for (let index = 83; index >= 0; index -= 1) {
    const day = new Date(now.getTime() - index * 86_400_000);
    const key = new Intl.DateTimeFormat("en-CA", { timeZone: calendar.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(day);
    cells.push({ key, active: last84.has(key) });
  }

  const today = new Date();
  const monthStart = `${todayKey.slice(0, 7)}-01`;
  const daysThisMonth = calendar.calendar.filter((day) => day >= monthStart).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Study streaks"
        description={`A qualifying day needs a completed lesson, a passed quiz, or at least 15 minutes of server-verified study time — computed in your timezone (${calendar.timezone}). Opening pages or logging in does not count.`}
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "My Learning", href: "/dashboard/learning" }, { label: "Streaks" }]}
      />

      <div className="grid gap-3 sm:grid-cols-4">
        <Card><CardContent className="p-4"><Flame className="size-4 text-primary" aria-hidden /><p className="mt-2 text-2xl font-semibold tabular-nums">{calendar.currentStreak}</p><p className="text-xs text-muted-foreground">Current streak (days)</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{calendar.longestStreak}</p><p className="text-xs text-muted-foreground">Longest streak</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{daysThisMonth}</p><p className="text-xs text-muted-foreground">Qualifying days this month</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{calendar.calendar.length}</p><p className="text-xs text-muted-foreground">Qualifying days (12 weeks)</p></CardContent></Card>
      </div>

      {calendar.calendar.length === 0 ? (
        <EmptyState icon={CalendarDays} title="No qualifying days yet" description="Complete a lesson, pass a quiz, or log a study session of 15+ minutes to start your streak." />
      ) : (
        <section aria-label="Study calendar (last 12 weeks)" className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">Study calendar — last 12 weeks</h2>
          <div className="mt-3 grid grid-cols-14 gap-1" style={{ gridTemplateColumns: "repeat(14, minmax(0, 1fr))" }}>
            {cells.map((cell) => (
              <div
                key={cell.key}
                title={`${cell.key}${cell.active ? " — qualifying activity" : ""}`}
                className={`aspect-square rounded-sm ${cell.active ? "bg-primary" : "bg-secondary/60"} ${cell.key === todayKey ? "ring-1 ring-ring" : ""}`}
              />
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>Lessons completed: {calendar.eventCounts.lesson ?? 0}</span>
            <span>Quizzes passed: {calendar.eventCounts.quiz ?? 0}</span>
            <span>Study sessions ≥ 15 min: {calendar.eventCounts.study ?? 0}</span>
            {preference?.timezone && preference.timezone !== calendar.timezone ? <span className="italic">Using profile timezone {preference.timezone}</span> : null}
          </div>
        </section>
      )}
      <p className="text-xs text-muted-foreground">
        Streaks reward consistency, not volume — take breaks when you need them. A missed day simply resets the current streak; your longest streak is kept.
      </p>
    </div>
  );
}
