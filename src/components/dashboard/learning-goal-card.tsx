import Link from "next/link";
import { Target } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { LearningGoalDTO } from "@/modules/goals/service";

function formatTarget(goal: LearningGoalDTO): string | null {
  if (goal.targetMinutesPerDay) return `${goal.targetMinutesPerDay} min/day`;
  if (goal.targetDate)
    return `by ${new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(goal.targetDate)}`;
  return null;
}

/** Single learning goal with its real progress against today's study time. */
export function LearningGoalCard({
  goal,
  todayMinutes,
  manageLink = false,
}: {
  goal: LearningGoalDTO;
  todayMinutes: number;
  manageLink?: boolean;
}) {
  const target = formatTarget(goal);
  const progressPct =
    goal.targetMinutesPerDay && goal.status === "ACTIVE"
      ? Math.min(100, Math.round((todayMinutes / goal.targetMinutesPerDay) * 100))
      : goal.status === "COMPLETED"
        ? 100
        : null;

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Target className="size-3.5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-medium text-foreground">{goal.title}</p>
              {goal.description ? (
                <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{goal.description}</p>
              ) : null}
            </div>
          </div>
          <Badge variant={goal.status === "COMPLETED" ? "default" : "secondary"}>{goal.status}</Badge>
        </div>
        {target ? <p className="text-xs text-muted-foreground">Target: {target}</p> : null}
        {progressPct !== null ? (
          <div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
              <div className="h-full rounded-full bg-primary" style={{ width: `${progressPct}%` }} />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {goal.status === "COMPLETED"
                ? "Completed"
                : `${progressPct}% of today's target (${todayMinutes} min studied)`}
            </p>
          </div>
        ) : null}
        {manageLink ? (
          <Button variant="ghost" size="sm" className="h-7 px-2" asChild>
            <Link href="/dashboard/goals">Manage goals</Link>
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
