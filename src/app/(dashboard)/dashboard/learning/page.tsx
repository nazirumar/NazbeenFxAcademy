import Link from "next/link";
import { Flame, GraduationCap, Route, Sparkles, Target, Zap, Award } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { CourseProgressCard } from "@/components/dashboard/course-progress-card";
import { RecommendationActions } from "@/components/learning/learning-controls";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getEnrollments } from "@/modules/dashboard/queries";
import { getLearningAnalytics } from "@/modules/learning/analytics";
import { listRecommendations, refreshRecommendations } from "@/modules/learning/recommendations";
import { getStreak } from "@/modules/learning/streaks";

export const metadata = { title: "My Learning — Nazbeen Academy" };

/**
 * Learning hub — recommendations (evidence-based, deterministic), real
 * streak/XP/goal snapshots, then the existing enrollment grid.
 */
export default async function LearningHubPage() {
  const user = await requireAuthenticatedUser("/dashboard/learning");
  // Refresh deterministic recommendations + streak cache opportunistically
  // (bounded, idempotent — like the Phase 11 reminder sweep).
  await refreshRecommendations(user.id).catch(() => undefined);
  const [enrollments, analytics, recommendations, streak] = await Promise.all([
    getEnrollments(user.id),
    getLearningAnalytics(user),
    listRecommendations(user.id),
    getStreak(user.id).catch(() => null),
  ]);

  const stats = [
    { label: "Lessons completed", value: analytics.lessonsCompleted, icon: GraduationCap, href: "/dashboard/learning/analytics" },
    { label: "Current streak", value: `${streak?.currentStreak ?? 0} day(s)`, icon: Flame, href: "/dashboard/learning/streaks" },
    { label: "Total XP", value: analytics.xp.total, icon: Zap, href: "/dashboard/learning/points" },
    { label: "Achievements", value: `${analytics.achievements.earnedCount} earned`, icon: Sparkles, href: "/dashboard/learning/achievements" },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        title="My learning"
        description="Your personalized roadmap, progress, skills and study habits — computed from your real learning records."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "My Learning" }]}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.label}>
            <CardContent className="p-4">
              <stat.icon className="size-4 text-primary" aria-hidden />
              <p className="mt-2 text-2xl font-semibold tabular-nums">{stat.value}</p>
              <Link href={stat.href} className="text-xs text-muted-foreground hover:text-primary hover:underline">{stat.label}</Link>
            </CardContent>
          </Card>
        ))}
      </div>

      <section aria-label="Recommended next steps" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Recommended next steps</h2>
          <Link href="/dashboard/learning/analytics" className="text-sm text-primary underline-offset-4 hover:underline">Analytics →</Link>
        </div>
        {recommendations.open.length === 0 ? (
          <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">
            No recommendations right now. Enroll in a course or learning path — suggestions appear when your records show something useful to review.
          </p>
        ) : (
          <ul className="space-y-2">
            {recommendations.open.slice(0, 5).map((recommendation) => (
              <li key={recommendation.id} className="rounded-xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary" className="font-normal">{recommendation.kind.replaceAll("_", " ").toLowerCase()}</Badge>
                      <Link href={recommendation.href ?? "/dashboard/learning"} className="font-medium hover:text-primary hover:underline">{recommendation.refTitle}</Link>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{recommendation.reason}</p>
                  </div>
                  <RecommendationActions recommendationId={recommendation.id} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Roadmaps, goals and skills" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <Route className="size-4 text-primary" aria-hidden />
            <p className="mt-2 font-semibold">Roadmap</p>
            <p className="text-sm text-muted-foreground">
              {analytics.paths.enrolled > 0 ? `${analytics.paths.enrolled} path(s) in progress — ${analytics.paths.percent}% average completion.` : "Browse structured learning paths and start one."}
            </p>
            <Button asChild size="sm" variant="outline" className="mt-2"><Link href="/dashboard/learning/roadmap">Open roadmap</Link></Button>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <Target className="size-4 text-primary" aria-hidden />
            <p className="mt-2 font-semibold">Goals</p>
            <p className="text-sm text-muted-foreground">
              {analytics.goals.active > 0 ? `${analytics.goals.active} active goal(s), ${analytics.goals.completed} completed.` : "Set a study goal to build consistency."}
            </p>
            <Button asChild size="sm" variant="outline" className="mt-2"><Link href="/dashboard/learning/goals">Manage goals</Link></Button>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <Award className="size-4 text-primary" aria-hidden />
            <p className="mt-2 font-semibold">Skills</p>
            <p className="text-sm text-muted-foreground">
              {analytics.skills.length > 0
                ? `${analytics.skills.reduce((sum, bucket) => sum + bucket.demonstrated, 0)} demonstrated across ${analytics.skills.length} categories — based on recorded evidence.`
                : "Your skill map appears here once related lessons and quizzes are recorded."}
            </p>
            <Button asChild size="sm" variant="outline" className="mt-2"><Link href="/dashboard/learning/skills">Open skill map</Link></Button>
          </CardContent>
        </Card>
      </section>

      <section aria-label="Your courses" className="space-y-3">
        <h2 className="text-lg font-semibold">Your courses</h2>
        {enrollments.length === 0 ? (
          <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">
            No course enrollments yet — <Link href="/academy" className="text-primary underline-offset-4 hover:underline">browse the academy</Link> to start.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {enrollments.slice(0, 9).map((enrollment) => (
              <CourseProgressCard key={enrollment.id} enrollment={enrollment} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
