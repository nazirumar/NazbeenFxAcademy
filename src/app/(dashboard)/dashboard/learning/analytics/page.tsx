import { BookOpen, CheckCircle2, Clock, Flame, ListChecks, Route, Sparkles, Zap } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getLearningAnalytics } from "@/modules/learning/analytics";

/** Learning analytics — real database aggregates; no fabricated data, no
 * trading-performance inference. Bars are inline (no chart library needed). */
export default async function AnalyticsPage() {
  const user = await requireAuthenticatedUser("/dashboard/learning/analytics");
  const a = await getLearningAnalytics(user);
  const maxWeekly = Math.max(1, ...a.weeklyActivity.map((row) => Math.max(row.lessons, row.quizzes, Math.round(row.minutes / 30))));

  const cards = [
    { label: "Courses completed", value: `${a.courses.completed} / ${a.courses.enrolled + a.courses.completed}`, icon: CheckCircle2, note: `${a.courses.completionPercent}% completion rate` },
    { label: "Lessons completed", value: a.lessonsCompleted, icon: BookOpen, note: `${a.lessonsStarted} started` },
    { label: "Quiz performance", value: `${a.quizPassRate}%`, icon: ListChecks, note: a.averageScore !== null ? `${a.quizPasses} passed · avg score ${a.averageScore}%` : `${a.quizPasses} passed of ${a.quizAttempts} attempts` },
    { label: "Study time", value: `${a.studyTimeMinutes} min`, icon: Clock, note: `${a.studyTimeLast30} min in the last 30 days` },
    { label: "Current streak", value: `${a.streak.currentStreak} d`, icon: Flame, note: `Longest: ${a.streak.longestStreak} d (${a.streak.timezone})` },
    { label: "Total XP", value: a.xp.total, icon: Zap, note: `${a.xp.last30} in the last 30 days` },
    { label: "Achievements", value: `${a.achievements.earnedCount} / ${a.achievements.totalPublished}`, icon: Sparkles, note: "Verified milestones only" },
    { label: "Learning paths", value: `${a.paths.completed} / ${a.paths.enrolled}`, icon: Route, note: `${a.paths.percent}% average progress` },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Learning analytics"
        description="Every figure is computed from your real learning records. This measures learning activity — it never infers or predicts trading performance."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "My Learning", href: "/dashboard/learning" }, { label: "Analytics" }]}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <Card key={card.label}>
            <CardContent className="p-4">
              <card.icon className="size-4 text-primary" aria-hidden />
              <p className="mt-2 text-2xl font-semibold tabular-nums">{card.value}</p>
              <p className="text-xs text-muted-foreground">{card.label}</p>
              <p className="mt-1 text-xs text-muted-foreground">{card.note}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <section aria-label="Weekly activity" className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Weekly activity (lessons, passed quizzes, study minutes)</h2>
        <div className="mt-4 space-y-3">
          {a.weeklyActivity.map((row) => (
            <div key={row.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{row.label}</span>
                <span>{row.lessons} lessons · {row.quizzes} quizzes · {row.minutes} min</span>
              </div>
              <div className="flex gap-1" role="img" aria-label={`${row.label}: ${row.lessons} lessons, ${row.quizzes} quizzes, ${row.minutes} study minutes`}>
                <div className="h-2 rounded-sm bg-primary" style={{ width: `${(row.lessons / maxWeekly) * 100}%` }} />
                <div className="h-2 rounded-sm bg-primary/60" style={{ width: `${(row.quizzes / maxWeekly) * 100}%` }} />
                <div className="h-2 rounded-sm bg-secondary" style={{ width: `${(row.minutes / 30 / maxWeekly) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section aria-label="Monthly activity" className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Monthly activity</h2>
        <ul className="mt-2 grid gap-1.5 text-sm sm:grid-cols-3">
          {a.monthlyActivity.map((row) => (
            <li key={row.label} className="rounded-md bg-secondary/40 px-3 py-2">
              <p className="font-medium tabular-nums">{row.lessons} lessons</p>
              <p className="text-xs text-muted-foreground">{row.label} · {row.minutes} study min</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Skill progress" className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Skill progress by category</h2>
        {a.skills.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No skill evidence recorded yet.</p>
        ) : (
          <ul className="mt-2 grid gap-1.5 text-sm sm:grid-cols-2">
            {a.skills.map((row) => (
              <li key={row.category} className="flex items-center justify-between rounded-md bg-secondary/40 px-3 py-2">
                <span>{row.category}</span>
                <span className="text-xs text-muted-foreground">{row.demonstrated} demonstrated · {row.active} active / {row.total}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
