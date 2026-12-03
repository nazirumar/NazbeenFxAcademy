import { PageHeader } from "@/components/shared/page-header";
import { AchievementEditor } from "@/components/learning/admin-controls";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";

/** Admin achievement manager — declarative criteria only. */
export default async function AdminAchievementsPage() {
  await requireMinimumRole("ADMIN", "/admin/learning");
  const achievements = await db.achievement.findMany({ include: { _count: { select: { earned: true } } }, orderBy: { createdAt: "asc" } });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Achievements"
        description="Declarative criteria (metric + threshold) — no arbitrary code executes. Awards dedupe per student; earning dates are immutable."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Learning", href: "/admin/learning" }, { label: "Achievements" }]}
      />
      <ul className="space-y-2">
        {achievements.map((achievement) => {
          const criteria = achievement.criteria as { metric?: string; threshold?: number };
          return (
            <li key={achievement.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
              <div>
                <span className="font-medium">{achievement.name}</span> <span className="ml-1 font-mono text-xs text-muted-foreground">{achievement.slug}</span>
                <p className="text-xs text-muted-foreground">
                  {achievement.criteria ? `${criteria.metric} ≥ ${criteria.threshold}` : "invalid criteria"} · {achievement.xpReward} XP · {achievement.category}{achievement.isPublished ? "" : " · unpublished"}
                </p>
              </div>
              <span className="text-xs text-muted-foreground">{achievement._count.earned} earned</span>
            </li>
          );
        })}
      </ul>
      <section aria-label="Create achievement" className="rounded-xl border border-border bg-surface p-4">
        <h2 className="mb-3 text-sm font-semibold">Create achievement</h2>
        <AchievementEditor />
      </section>
    </div>
  );
}
