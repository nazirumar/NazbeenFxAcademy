import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";

/** Milestones = completed learning path stages (XP event source of record). */
export default async function AdminMilestonesPage() {
  await requireMinimumRole("ADMIN", "/admin/learning");
  const milestones = await db.xPTransaction.findMany({
    where: { eventType: { in: ["PATH_STAGE_COMPLETED", "PATH_COMPLETED"] } },
    include: { user: { select: { name: true, email: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Milestones"
        description="Completed learning-path stages and paths — each milestone is recorded once in the XP ledger with its source and timestamp."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Learning", href: "/admin/learning" }, { label: "Milestones" }]}
      />
      {milestones.length === 0 ? (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No milestones recorded yet.</p>
      ) : (
        <ul className="space-y-2">
          {milestones.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
              <div>
                <span className="font-medium">{row.reason}</span>
                <span className="ml-2 text-xs text-muted-foreground">{row.user.name ?? row.user.email}</span>
              </div>
              <span className="text-xs text-muted-foreground">{row.eventType.replaceAll("_", " ").toLowerCase()} · {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(row.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
