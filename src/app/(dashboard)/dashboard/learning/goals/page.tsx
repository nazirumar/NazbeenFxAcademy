import { Target } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { CreateGoalForm, GoalControls } from "@/components/learning/learning-controls";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { GOAL_TYPES, listTypedGoals } from "@/modules/learning/goals";
import { listPublishedPaths } from "@/modules/learning/paths";
import { listStudentSkills } from "@/modules/learning/skills";
import { db } from "@/lib/db";

/** Typed learning goals with progress computed from real learning events. */
export default async function GoalsPage() {
  const user = await requireAuthenticatedUser("/dashboard/learning/goals");
  const [goalList, courses, paths, skills] = await Promise.all([
    listTypedGoals(user.id),
    db.course.findMany({ where: { status: "PUBLISHED" }, select: { id: true, title: true }, orderBy: { title: "asc" }, take: 100 }),
    listPublishedPaths(),
    listStudentSkills(user.id),
  ]);
  const activeGoals = goalList.goals.filter((goal) => goal.status === "ACTIVE");
  const otherGoals = goalList.goals.filter((goal) => goal.status !== "ACTIVE");

  return (
    <div className="space-y-8">
      <PageHeader
        title="Learning goals"
        description="Progress is computed from real learning events — lesson completions, quiz passes, study time and streak days. Refresh any goal to recalculate."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "My Learning", href: "/dashboard/learning" }, { label: "Goals" }]}
      />

      <section aria-label="Create a goal" className="rounded-xl border border-border bg-surface p-4">
        <h2 className="mb-3 text-sm font-semibold">Create a goal</h2>
        <CreateGoalForm
          types={GOAL_TYPES.map((type) => ({ value: type.value, label: type.label, needsRef: type.needsRef, defaultTarget: type.defaultTarget }))}
          courses={courses}
          paths={paths.map((path) => ({ id: path.id, title: path.title }))}
          skills={skills.map((row) => ({ id: row.skill.id, name: row.skill.name }))}
        />
      </section>

      <section aria-label="Active goals" className="space-y-3">
        <h2 className="text-lg font-semibold">Active ({activeGoals.length})</h2>
        {activeGoals.length === 0 ? (
          <EmptyState icon={Target} title="No active goals" description="Create one above — small weekly goals are the most reliable way to build consistency." />
        ) : (
          <ul className="space-y-2">
            {activeGoals.map((goal) => {
              const percent = goal.targetValue && goal.targetValue > 0 ? Math.min(100, Math.round((goal.currentValue / goal.targetValue) * 100)) : 0;
              return (
                <li key={goal.id} className="rounded-xl border border-border bg-surface p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{goal.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {goal.goalType ? goal.goalType.replaceAll("_", " ").toLowerCase() : "custom"}
                        {goal.refTitle ? ` · ${goal.refTitle}` : ""}
                        {goal.targetDate ? ` · by ${new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(goal.targetDate)}` : ""}
                      </p>
                    </div>
                    <Badge variant="secondary" className="font-normal">{goal.currentValue} / {goal.targetValue ?? "—"} {percent}%</Badge>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
                  </div>
                  <div className="mt-3"><GoalControls goalId={goal.id} status={goal.status} /></div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {otherGoals.length > 0 ? (
        <section aria-label="Past goals" className="space-y-3">
          <h2 className="text-lg font-semibold">History</h2>
          <ul className="space-y-2">
            {otherGoals.map((goal) => (
              <li key={goal.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
                <div>
                  <span className="font-medium">{goal.title}</span>
                  <span className="ml-2 text-xs text-muted-foreground">{goal.status.toLowerCase()}{goal.completedAt ? ` · ${new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(goal.completedAt)}` : ""}</span>
                </div>
                <GoalControls goalId={goal.id} status={goal.status} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
