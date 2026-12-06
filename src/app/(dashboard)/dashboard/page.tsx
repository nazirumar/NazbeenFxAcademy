import Link from "next/link";
import {
  BookOpen,
  ChartLine,
  CircleCheck,
  Clock,
  Compass,
  Target,
  TrendingUp,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { ActivityTimeline } from "@/components/dashboard/activity-timeline";
import { LearningGoalCard } from "@/components/dashboard/learning-goal-card";
import { StatCard } from "@/components/dashboard/stat-card";
import { ToolStatusBadge } from "@/components/dashboard/tool-status-badge";
import { UpcomingNewsCard } from "@/components/dashboard/upcoming-news-card";
import { WeeklyActivityChart } from "@/components/dashboard/weekly-activity-chart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { TOOL_FEATURES } from "@/config/tools-data";
import { isAdmin, requireAuthenticatedUser } from "@/lib/authorization";
import { hasMinimumRole } from "@/modules/auth/roles";
import { getPublishedCourses } from "@/modules/courses/queries";
import {
  getActiveGoalsWithProgress,
  getContinueLearning,
  getLearningOverview,
  getRecentActivity,
  getTodayStudySeconds,
  getUnreadNotificationCount,
  getWeeklyStudySeries,
} from "@/modules/dashboard/queries";
import { getOrCreatePreferences } from "@/modules/users/service";
import { getUpcomingNews } from "@/modules/news/store";

export default async function DashboardOverviewPage() {
  const user = await requireAuthenticatedUser();
  const firstName = user.name?.trim().split(/\s+/)[0] ?? "there";

  const [overview, continueLearning, goalsWithProgress, weeklySeries, recentActivity, unreadCount, preferences] =
    await Promise.all([
      getLearningOverview(user.id),
      getContinueLearning(user.id),
      getActiveGoalsWithProgress(user.id),
      getWeeklyStudySeries(user.id),
      getRecentActivity(user.id, 6),
      getUnreadNotificationCount(user.id),
      getOrCreatePreferences(user.id),
    ]);

  const todayMinutes = Math.round((await getTodayStudySeconds(user.id)) / 60);
  const studyMinutes7d = Math.round(overview.studySeconds7d / 60);
  const recommended = (await getPublishedCourses(2));
  const upcomingNews = await getUpcomingNews(5).catch(() => []);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${firstName}`}
        description="Your command center. Every number below comes from your own account activity — empty means empty."
        crumbs={[{ label: "Dashboard" }]}
      />

      {hasMinimumRole(user, "INSTRUCTOR") ? (
        <Card className="border-primary/25 bg-primary/5">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-foreground">
                {isAdmin(user) ? "You have admin access" : "You have instructor access"}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {isAdmin(user)
                  ? "Create a course, add the curriculum, then publish it from the course page once a module and lesson are published."
                  : "Create and edit the courses you are assigned to teach."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {isAdmin(user) ? (
                <>
                  <Button asChild size="sm">
                    <Link href="/admin/courses/new">New course</Link>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link href="/admin/courses">All courses</Link>
                  </Button>
                  <Button asChild size="sm" variant="ghost">
                    <Link href="/admin">Admin console</Link>
                  </Button>
                </>
              ) : (
                <Button asChild size="sm">
                  <Link href="/instructor">Instructor studio</Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Learning overview — real counts only */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard icon={BookOpen} label="Courses enrolled" value={overview.enrolled} hint="Your active course enrollments" />
        <StatCard icon={Compass} label="In progress" value={overview.inProgress} hint="Courses with active enrollment" />
        <StatCard icon={CircleCheck} label="Completed courses" value={overview.completed} hint="Finished enrollments" />
        <StatCard icon={TrendingUp} label="Lessons completed" value={overview.lessonsCompleted} hint="Completed lessons in your enrolled courses" />
        <StatCard icon={Clock} label="Study time (7 days)" value={`${studyMinutes7d} min`} hint="Tracked automatically while you're on dashboard pages" />
        <StatCard icon={Target} label="Active goals" value={overview.activeGoals} hint={`${overview.completedGoals} completed so far`} />
      </div>

      {/* Continue learning */}
      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">Continue learning</h2>
          {continueLearning ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-foreground">{continueLearning.course.title}</p>
                <p className="text-xs text-muted-foreground">{continueLearning.progress}% complete</p>
              </div>
              <Button size="sm" asChild>
                <Link href={`/learn/${continueLearning.course.slug}`}>Resume course</Link>
              </Button>
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">
              Nothing to resume yet. Course enrollment opens together with the lesson engine — until
              then this stays honestly empty instead of pretending you have progress.
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Weekly study activity */}
        <Card>
          <CardContent className="p-6">
            <h2 className="text-sm font-semibold text-foreground">Weekly study activity</h2>
            <div className="mt-3">
              <WeeklyActivityChart series={weeklySeries} targetMinutes={preferences.dailyStudyGoalMinutes} />
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Today: {todayMinutes} min · Daily target: {preferences.dailyStudyGoalMinutes} min
              {todayMinutes >= preferences.dailyStudyGoalMinutes ? " — met for today." : "."}
            </p>
          </CardContent>
        </Card>

        {/* Learning goals */}
        <Card>
          <CardContent className="flex h-full flex-col p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">Learning goals</h2>
              <Button variant="ghost" size="sm" className="h-7 px-2" asChild>
                <Link href="/dashboard/goals">Manage</Link>
              </Button>
            </div>
            <div className="mt-3 flex-1 space-y-3">
              {goalsWithProgress.goals.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No goals yet. Goals keep learning consistent — e.g. “Study 30 minutes per day” or
                  “Review risk management this week”.{" "}
                  <Link href="/dashboard/goals" className="font-medium text-primary underline-offset-4 hover:underline">
                    Create your first goal
                  </Link>
                  .
                </p>
              ) : (
                goalsWithProgress.goals.map((goal) => (
                  <LearningGoalCard key={goal.id} goal={goal} todayMinutes={todayMinutes} />
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Recent activity */}
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">Recent activity</h2>
              {unreadCount > 0 ? (
                <Badge variant="secondary">{unreadCount} unread notification{unreadCount === 1 ? "" : "s"}</Badge>
              ) : null}
            </div>
            <div className="mt-4">
              <ActivityTimeline items={recentActivity} />
            </div>
          </CardContent>
        </Card>

        {/* Recommendations from the real catalog */}
        <Card>
          <CardContent className="flex h-full flex-col p-6">
            <h2 className="text-sm font-semibold text-foreground">Recommended next</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              From the planned curriculum — free courses you can start with.
            </p>
            <div className="mt-3 flex-1 space-y-3">
              {recommended.map((course) => (
                <Link
                  key={course.slug}
                  href={`/academy/${course.slug}`}
                  className="block rounded-lg border border-border p-3 outline-none hover:border-primary/50 focus-visible:border-primary"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium text-foreground">{course.title}</p>
                    <Badge variant="secondary">{course.difficulty.toLowerCase()}</Badge>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{course.shortDescription}</p>
                </Link>
              ))}
            </div>
            <Button variant="outline" size="sm" className="mt-3 w-fit" asChild>
              <Link href="/academy">Browse the full catalog</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* High-impact news — stored from the browser scraper, UTC */}
      <Card>
        <CardContent className="p-6">
          <UpcomingNewsCard events={upcomingNews} />
        </CardContent>
      </Card>

      {/* Tools overview — real availability states */}
      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">Platform tools</h2>
          <p className="mt-1 text-xs text-muted-foreground">Actual availability — nothing here pretends to work before it ships.</p>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {TOOL_FEATURES.map((tool) => (
              <li key={tool.slug} className="flex items-start justify-between gap-3 rounded-lg border border-border p-3">
                <div className="flex items-start gap-2.5">
                  <ChartLine className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-medium text-foreground">{tool.name}</p>
                    <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{tool.tagline}</p>
                  </div>
                </div>
                <ToolStatusBadge status={tool.availability} />
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {/* Getting started — only while there is no enrollment data to show */}
      {overview.enrolled === 0 ? (
        <Card>
          <CardContent className="p-6">
            <h2 className="text-sm font-semibold text-foreground">Getting started</h2>
            <ol className="mt-3 space-y-2.5 text-sm text-muted-foreground">
              <li className="flex gap-2.5">
                <span className="font-mono text-xs font-medium text-primary">01</span>
                <span>
                  Set a{" "}
                  <Link href="/dashboard/goals" className="font-medium text-primary underline-offset-4 hover:underline">
                    learning goal
                  </Link>{" "}
                  — consistency is the skill that compounds.
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="font-mono text-xs font-medium text-primary">02</span>
                <span>
                  Review the{" "}
                  <Link href="/academy" className="font-medium text-primary underline-offset-4 hover:underline">
                    planned curriculum
                  </Link>{" "}
                  so you know what you will learn and in which order.
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="font-mono text-xs font-medium text-primary">03</span>
                <span>
                  Read the{" "}
                  <Link href="/about" className="font-medium text-primary underline-offset-4 hover:underline">
                    risk-management principles
                  </Link>{" "}
                  — they are the foundation of everything else.
                </span>
              </li>
            </ol>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
