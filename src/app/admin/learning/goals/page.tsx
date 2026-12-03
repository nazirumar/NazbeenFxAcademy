import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";

/** Admin goals overview — real rows only. */
export default async function AdminGoalsPage() {
  await requireMinimumRole("ADMIN", "/admin/learning");
  const goals = await db.learningGoal.findMany({
    include: { user: { select: { name: true, email: true } } },
    orderBy: { updatedAt: "desc" },
    take: 100,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student goals"
        description="Recent learning goals across the academy. Progress values are computed from real learning events; staff cannot edit a student's goal directly."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Learning", href: "/admin/learning" }, { label: "Goals" }]}
      />
      {goals.length === 0 ? (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No goals created yet.</p>
      ) : (
        <ul className="space-y-2">
          {goals.map((goal) => (
            <li key={goal.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
              <div>
                <span className="font-medium">{goal.title}</span>
                <span className="ml-2 text-xs text-muted-foreground">{goal.user.name ?? goal.user.email}</span>
                <p className="text-xs text-muted-foreground">{goal.goalType ? goal.goalType.replaceAll("_", " ").toLowerCase() : "custom"} · {goal.currentValue}/{goal.targetValue ?? "—"}</p>
              </div>
              <span className="text-xs text-muted-foreground">{goal.status.toLowerCase()}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
