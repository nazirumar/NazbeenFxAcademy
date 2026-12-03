import { Target } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { GoalActions } from "@/components/dashboard/goal-actions";
import { GoalCreateForm } from "@/components/dashboard/goal-create-form";
import { LearningGoalCard } from "@/components/dashboard/learning-goal-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getTodayStudySeconds } from "@/modules/dashboard/queries";
import { listGoals } from "@/modules/goals/service";

export const metadata = { title: "Learning goals — Nazbeen Academy" };

export default async function GoalsPage() {
  const user = await requireAuthenticatedUser("/dashboard/goals");
  const [goals, todaySeconds] = await Promise.all([
    listGoals(user.id),
    getTodayStudySeconds(user.id),
  ]);
  const todayMinutes = Math.round(todaySeconds / 60);

  const active = goals.filter((g) => g.status === "ACTIVE");
  const completed = goals.filter((g) => g.status === "COMPLETED");
  const archived = goals.filter((g) => g.status === "ARCHIVED");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Learning goals"
        description={`Goals build consistency and process awareness. Studied today: ${todayMinutes} min — progress against daily targets updates automatically from tracked study time.`}
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Learning goals" }]}
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          {goals.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="p-6 text-sm text-muted-foreground">
                No goals yet. Examples that fit the academy&apos;s philosophy: “Study 30 minutes per
                day”, “Complete three lessons weekly” (once lessons exist), “Finish Forex
                Foundations”, “Review risk management rules”. Goals reward consistency — never
                trading results.
              </CardContent>
            </Card>
          ) : (
            <>
              {active.length > 0 ? (
                <section className="space-y-3" aria-label="Active goals">
                  <h2 className="text-sm font-semibold text-foreground">
                    Active <Badge variant="secondary">{active.length}</Badge>
                  </h2>
                  {active.map((goal) => (
                    <div key={goal.id} className="space-y-2">
                      <LearningGoalCard goal={goal} todayMinutes={todayMinutes} />
                      <GoalActions goalId={goal.id} status={goal.status} />
                    </div>
                  ))}
                </section>
              ) : null}
              {completed.length > 0 ? (
                <section className="space-y-3" aria-label="Completed goals">
                  <h2 className="text-sm font-semibold text-foreground">
                    Completed <Badge variant="secondary">{completed.length}</Badge>
                  </h2>
                  {completed.map((goal) => (
                    <div key={goal.id} className="space-y-2">
                      <LearningGoalCard goal={goal} todayMinutes={todayMinutes} />
                      <GoalActions goalId={goal.id} status={goal.status} />
                    </div>
                  ))}
                </section>
              ) : null}
              {archived.length > 0 ? (
                <section className="space-y-3" aria-label="Archived goals">
                  <h2 className="text-sm font-semibold text-foreground">
                    Archived <Badge variant="secondary">{archived.length}</Badge>
                  </h2>
                  {archived.map((goal) => (
                    <div key={goal.id} className="space-y-2">
                      <LearningGoalCard goal={goal} todayMinutes={todayMinutes} />
                      <GoalActions goalId={goal.id} status={goal.status} />
                    </div>
                  ))}
                </section>
              ) : null}
            </>
          )}
        </div>

        <Card className="h-fit lg:sticky lg:top-20">
          <CardContent className="p-6">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Target className="size-4 text-primary" aria-hidden="true" />
              New goal
            </h2>
            <div className="mt-4">
              <GoalCreateForm />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
