import { addDays } from "@/modules/journal/review-dates";
import { daysAgoIsoDate } from "@/modules/journal/time";
import { PageHeader } from "@/components/shared/page-header";
import { JournalNav } from "@/components/journal/journal-nav";
import { ReviewForm } from "@/components/journal/review-forms";
import { Card, CardContent } from "@/components/ui/card";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { listAccounts, listReviews } from "@/modules/journal/data";
import { loadAnalyticsRows, loadMistakeRows } from "@/modules/journal/data";
import { reviewPeriodSummary } from "@/modules/journal/reports";
import { formatMinor } from "@/modules/journal/trade-calculations";

/**
 * Reviews — weekly/monthly self-reviews with a period summary computed from
 * ACTUAL journal records (never fabricated observations).
 */
export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requireAuthenticatedUser("/dashboard/journal/reviews");
  const params = await searchParams;
  const periodStartParam = /^\d{4}-\d{2}-\d{2}$/.test(params.period ?? "")
    ? params.period!
    : daysAgoIsoDate(7);
  const periodStart = new Date(`${periodStartParam}T00:00:00Z`);
  const periodEnd = addDays(periodStart, 7);

  const [reviews, accounts, rows, mistakes] = await Promise.all([
    listReviews(user.id),
    listAccounts(user.id),
    loadAnalyticsRows(user.id, {}),
    loadMistakeRows(user.id, {}),
  ]);
  const summary = reviewPeriodSummary(rows, mistakes, periodStart, periodEnd);
  const currency = summary.currency ?? (accounts[0]?.baseCurrency ?? "USD");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trading reviews"
        description="Weekly and monthly reviews over your own journal — the period summary is computed from real records, your reflections stay yours to write."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Trading Journal", href: "/dashboard/journal" }, { label: "Reviews" }]}
      />
      <JournalNav />

      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">Period summary ({periodStartParam} → {periodEnd.toISOString().slice(0, 10)})</h2>
          {summary.hasData ? (
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
              <div><dt className="text-xs text-muted-foreground">Closed trades</dt><dd className="mt-0.5 font-semibold tabular-nums">{summary.closedTrades}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Win rate</dt><dd className="mt-0.5 font-semibold tabular-nums">{summary.winRatePercent ?? "—"}%</dd></div>
              <div><dt className="text-xs text-muted-foreground">Net P&L</dt><dd className="mt-0.5 font-semibold tabular-nums">{formatMinor(summary.netPnlMinor, currency)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Average R</dt><dd className="mt-0.5 font-semibold tabular-nums">{summary.averageRMultiple ?? "—"}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Discipline avg</dt><dd className="mt-0.5 font-semibold tabular-nums">{summary.disciplineAverage ?? "—"}/10</dd></div>
              <div><dt className="text-xs text-muted-foreground">Top mistakes</dt><dd className="mt-0.5">{summary.topMistakes.map((mistake) => `${mistake.label} ×${mistake.count}`).join(", ") || "—"}</dd></div>
            </dl>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">No closed trades or recorded mistakes in this period yet — the summary stays empty rather than inventing numbers.</p>
          )}
          <form className="mt-4 flex flex-wrap items-end gap-3" action="/dashboard/journal/reviews" method="get">
            <label className="space-y-1 text-xs text-muted-foreground">
              Summary period start
              <input name="period" type="date" defaultValue={periodStartParam} className="h-9 rounded-md border border-border bg-background px-2 text-sm" />
            </label>
            <button type="submit" className="h-9 rounded-md bg-secondary px-3 text-sm text-foreground">Refresh summary</button>
          </form>
        </CardContent>
      </Card>

      <ReviewForm
        reviews={reviews.map((review) => ({
          id: review.id,
          periodType: review.periodType,
          periodStart: review.periodStart.toISOString().slice(0, 10),
          periodEnd: review.periodEnd.toISOString().slice(0, 10),
          accountId: review.accountId,
          accountName: review.account?.name ?? null,
          tradesReviewed: review.tradesReviewed,
          bestDecisions: review.bestDecisions,
          poorDecisions: review.poorDecisions,
          repeatedMistakes: review.repeatedMistakes,
          lessonsLearned: review.lessonsLearned,
          strategyObservations: review.strategyObservations,
          improvementGoals: review.improvementGoals,
        }))}
        accounts={accounts.map((account) => ({ id: account.id, name: account.name }))}
        suggestedPeriodStart={periodStartParam}
      />
    </div>
  );
}
