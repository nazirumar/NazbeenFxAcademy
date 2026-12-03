import { Target } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { AiJournalNav } from "@/components/ai-journal/ai-nav";
import { AiJournalGate } from "@/components/ai-journal/entitlement-gate";
import { GoalForms } from "@/components/ai-journal/goal-forms";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canAccessAiJournal } from "@/modules/journal/access";
import { listGoals } from "@/modules/ai-journal/data";
import { daysAgoIsoDate } from "@/modules/journal/time";

/** Personalized improvement plans — student-controlled, evidence-based. */
export default async function AiGoalsPage() {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/goals");
  if (!(await canAccessAiJournal(user))) {
    return <AiJournalGate crumb="Goals" />;
  }
  const goals = await listGoals(user.id);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Improvement plans"
        description="Measurable goals supported by recorded evidence — create, edit, complete, pause, archive or delete them. These are educational suggestions; the student stays in control and nothing is a performance guarantee."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Journal", href: "/dashboard/ai-journal" }, { label: "Goals" }]}
      />
      <AiJournalNav />
      <GoalForms
        goals={goals.map((goal) => ({
          id: goal.id,
          title: goal.title,
          description: goal.description,
          startDate: goal.startDate.toISOString().slice(0, 10),
          targetDate: goal.targetDate?.toISOString().slice(0, 10) ?? null,
          objective: goal.objective,
          completionCriteria: goal.completionCriteria,
          status: goal.status,
          progressNotes: goal.progressNotes,
        }))}
        suggestedStart={daysAgoIsoDate(0)}
      />
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Target className="size-3.5" aria-hidden="true" /> Tip: start from a generated insight, then phrase the plan so completion is checkable from your journal records.
      </p>
    </div>
  );
}
