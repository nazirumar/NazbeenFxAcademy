import { Zap } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { xpHistory, xpTotals } from "@/modules/learning/xp";

interface PointsPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

/** XP ledger view — immutable history with per-type breakdown. */
export default async function PointsPage({ searchParams }: PointsPageProps) {
  const user = await requireAuthenticatedUser("/dashboard/learning/points");
  const query = await searchParams;
  const page = Math.max(1, Number(query.page ?? "1") || 1);
  const [totals, history] = await Promise.all([xpTotals(user.id), xpHistory(user.id, page)]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Experience points"
        description="XP rewards learning only — lessons, quizzes, milestones, courses and goals. The ledger is append-only: corrections appear as explicit reversal entries, history is never edited."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "My Learning", href: "/dashboard/learning" }, { label: "Points" }]}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{totals.total}</p><p className="text-xs text-muted-foreground">Total XP</p></CardContent></Card>
        {totals.byType.slice(0, 2).map((row) => (
          <Card key={row.eventType}><CardContent className="p-4"><p className="text-2xl font-semibold tabular-nums">{row.points}</p><p className="text-xs text-muted-foreground">{row.eventType.replaceAll("_", " ").toLowerCase()} ({row.count})</p></CardContent></Card>
        ))}
      </div>

      {totals.byType.length > 2 ? (
        <section aria-label="XP by activity type" className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">By activity type</h2>
          <ul className="mt-2 grid gap-1.5 text-sm sm:grid-cols-2">
            {totals.byType.map((row) => (
              <li key={row.eventType} className="flex items-center justify-between rounded-md bg-secondary/40 px-2 py-1.5">
                <span className="text-muted-foreground">{row.eventType.replaceAll("_", " ").toLowerCase()}</span>
                <span className="font-medium tabular-nums">{row.points} XP · {row.count}×</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {history.total === 0 ? (
        <EmptyState icon={Zap} title="No XP transactions yet" description="Complete a lesson or pass a quiz — each verified learning event is recorded here exactly once." />
      ) : (
        <section aria-label="XP history">
          <ul className="space-y-2">
            {history.items.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
                <div>
                  <span className="font-medium">{row.reason}</span>
                  <span className="ml-2 text-xs text-muted-foreground">{row.eventType.replaceAll("_", " ").toLowerCase()}</span>
                  {row.points < 0 ? <span className="ml-2 text-xs text-destructive">reversal</span> : null}
                </div>
                <div className="text-right">
                  <span className={`font-semibold tabular-nums ${row.points < 0 ? "text-destructive" : "text-primary"}`}>{row.points > 0 ? `+${row.points}` : row.points} XP</span>
                  <p className="text-xs text-muted-foreground">{new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(row.createdAt)}</p>
                </div>
              </li>
            ))}
          </ul>
          {history.pageCount > 1 ? (
            <nav aria-label="Pagination" className="mt-3 flex items-center justify-center gap-3 text-sm">
              {history.page > 1 ? <a href={`/dashboard/learning/points?page=${history.page - 1}`} className="underline">Previous</a> : null}
              <span className="text-muted-foreground">Page {history.page} of {history.pageCount}</span>
              {history.page < history.pageCount ? <a href={`/dashboard/learning/points?page=${history.page + 1}`} className="underline">Next</a> : null}
            </nav>
          ) : null}
        </section>
      )}
    </div>
  );
}
