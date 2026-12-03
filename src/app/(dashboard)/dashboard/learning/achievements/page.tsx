import { Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { AchievementRefresh } from "@/components/learning/learning-controls";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { achievementGallery } from "@/modules/learning/achievements";

/** Achievement gallery — earned (real dates) + locked with honest progress. */
export default async function AchievementsPage() {
  const user = await requireAuthenticatedUser("/dashboard/learning/achievements");
  const gallery = await achievementGallery(user.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Achievements"
        description="Earned through verified learning activity only. Progress toward locked achievements is computed from your records."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "My Learning", href: "/dashboard/learning" }, { label: "Achievements" }]}
        actions={<AchievementRefresh />}
      />

      <section aria-label="Earned achievements" className="space-y-3">
        <h2 className="text-lg font-semibold">Earned ({gallery.earned.length})</h2>
        {gallery.earned.length === 0 ? (
          <EmptyState icon={Sparkles} title="No achievements earned yet" description="Complete your first lesson to earn First Steps — real milestones only, nothing is pre-awarded." />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {gallery.earned.map((achievement) => (
              <li key={achievement.slug} className="rounded-xl border border-primary/40 bg-primary/5 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-2xl" aria-hidden>{achievement.icon}</span>
                  {achievement.rarityLabel ? <Badge variant="secondary" className="font-normal">{achievement.rarityLabel}</Badge> : null}
                </div>
                <p className="mt-2 font-semibold">{achievement.name}</p>
                <p className="text-sm text-muted-foreground">{achievement.description}</p>
                <p className="mt-1 text-xs text-muted-foreground">Earned {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(achievement.earnedAt)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Locked achievements" className="space-y-3">
        <h2 className="text-lg font-semibold">Locked ({gallery.locked.length})</h2>
        {gallery.locked.length === 0 ? null : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {gallery.locked.map((achievement) => (
              <li key={achievement.slug} className="rounded-xl border border-border bg-surface p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-2xl opacity-50" aria-hidden>{achievement.icon}</span>
                  <Badge variant="outline" className="font-normal">{achievement.category}</Badge>
                </div>
                <p className="mt-2 font-semibold">{achievement.name}</p>
                <p className="text-sm text-muted-foreground">{achievement.description}</p>
                <div className="mt-2">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{achievement.current} / {achievement.criteria.threshold}</span>
                    <span>{achievement.percent}%</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-secondary">
                    <div className="h-full rounded-full bg-primary/60" style={{ width: `${achievement.percent}%` }} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
