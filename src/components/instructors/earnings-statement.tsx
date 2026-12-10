import Link from "next/link";
import { Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  formatEarningsPeriodRange,
  formatSignedMinor,
  type EarningsInstructor,
  type EarningsStatement,
} from "@/modules/instructors/earnings";

/**
 * Shared earnings-statement body for the instructor and admin views. Pure
 * server component: no client-side computation, no money movement.
 */
export function EarningsStatementView({
  instructor,
  statement,
  csvHref,
}: {
  instructor: EarningsInstructor;
  statement: EarningsStatement;
  csvHref: string;
}) {
  const hasRecords = statement.recordCount > 0;
  const periodOptions = [
    ...new Map(
      [
        { value: statement.period, label: statement.periodLabel },
        ...statement.availablePeriods,
      ].map((period) => [period.value, period]),
    ).values(),
  ].sort((a, b) => b.value.localeCompare(a.value));

  return (
    <div className="space-y-5">
      <section className="bg-surface flex flex-wrap items-end justify-between gap-3 rounded-xl border border-border p-4">
        <div>
          <p className="text-xs text-muted-foreground">Instructor</p>
          <p className="font-semibold text-foreground">{instructor.displayName}</p>
          <p className="text-xs text-muted-foreground">{instructor.email}</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <form method="get" className="flex items-end gap-2">
            <div className="space-y-1">
              <label htmlFor="period" className="block text-xs text-muted-foreground">
                Statement month
              </label>
              <select
                id="period"
                name="period"
                defaultValue={statement.period}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm"
              >
                {periodOptions.map((period) => (
                  <option key={period.value} value={period.value}>
                    {period.label}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" size="sm" variant="outline">
              View
            </Button>
          </form>
          {hasRecords ? (
            <Button size="sm" asChild>
              <a href={csvHref}>
                <Download className="size-3.5" aria-hidden="true" />
                Download CSV
              </a>
            </Button>
          ) : (
            <Button size="sm" disabled>
              <Download className="size-3.5" aria-hidden="true" />
              Download CSV
            </Button>
          )}
        </div>
      </section>

      <section aria-label="Statement totals" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {statement.totals.length > 0 ? (
          statement.totals.map((total) => (
            <div key={total.currency} className="bg-surface rounded-xl border border-border p-4">
              <p className="text-2xl font-semibold tabular-nums">
                {formatSignedMinor(total.netMinor, total.currency)}
              </p>
              <p className="text-xs text-muted-foreground">
                net for {statement.periodLabel} · {total.currency}
              </p>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                {formatSignedMinor(total.grossMinor, total.currency)} earned ·{" "}
                {formatSignedMinor(total.adjustmentsMinor, total.currency)} adjustments ·{" "}
                {total.recordCount} record(s)
              </p>
            </div>
          ))
        ) : (
          <div className="bg-surface rounded-xl border border-border p-4 text-sm text-muted-foreground sm:col-span-2 lg:col-span-3">
            No totals for {statement.periodLabel}.
          </div>
        )}
      </section>

      {!hasRecords ? (
        <section className="bg-surface rounded-xl border border-border p-4 text-sm">
          {statement.agreementCount === 0 ? (
            <p className="text-muted-foreground">
              No compensation agreement is on file for this instructor, so there is nothing to state
              yet. Statements appear once an administrator configures an agreement.
            </p>
          ) : (
            <p className="text-muted-foreground">
              No earnings are recorded for {statement.periodLabel}. Records appear when verified
              payments fall inside an agreement window and a financial administrator computes them.
            </p>
          )}
        </section>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[680px] text-sm">
            <caption className="sr-only">Earnings records for {statement.periodLabel}</caption>
            <thead className="bg-surface text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Date
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Agreement
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Source
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {statement.lines.map((line) => (
                <tr key={line.recordId} className="border-t border-border">
                  <td className="px-3 py-2 align-top text-muted-foreground tabular-nums">
                    {line.occurredAt.toISOString().slice(0, 10)}
                  </td>
                  <td className="px-3 py-2 align-top">
                    <span className="font-medium">
                      {line.agreementType.toLowerCase().replaceAll("_", " ")}
                    </span>
                    {line.percentage !== null ? (
                      <span className="text-muted-foreground"> · {line.percentage}%</span>
                    ) : null}
                    <span className="block text-xs text-muted-foreground">{line.scopeLabel}</span>
                  </td>
                  <td className="px-3 py-2 align-top">
                    <span>{line.sourceType.toLowerCase()}</span>
                    {line.sourceReference ? (
                      <span className="block font-mono text-xs text-muted-foreground">
                        {line.sourceReference}
                      </span>
                    ) : null}
                    {line.note ? (
                      <span className="block text-xs text-muted-foreground">{line.note}</span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 text-right align-top font-medium tabular-nums">
                    {formatSignedMinor(line.amountMinor, line.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section className="bg-surface space-y-2 rounded-xl border border-border p-4 text-xs text-muted-foreground">
        <p>
          <span className="font-semibold text-foreground">Calculated statement, not a payout.</span>{" "}
          Amounts are compensation calculated from verified membership payments and recorded
          adjustments. No funds are transferred by this page, and no bank details are stored.
        </p>
        <p>
          Statement months are UTC calendar months. Payment-based records are attributed to the
          verified payment date; refund, chargeback and adjustment records use the date the
          adjustment was recorded.
        </p>
        <p>
          Revenue-share records are calculated from verified membership payments inside the
          agreement window. Memberships are platform-wide, so shares are not attributed to
          individual courses. Amounts in different currencies are never combined.
        </p>
        <p>
          Agreement configuration and record management are restricted to financial administrators.
          Questions about a statement go to the academy billing team.
        </p>
        <p className="text-muted-foreground/80">
          Statement range: {formatEarningsPeriodRange(statement)} · generated{" "}
          {statement.generatedAt.toISOString().slice(0, 10)} ·{" "}
          <Link href="/risk-disclosure" className="underline-offset-4 hover:underline">
            education only
          </Link>
          .
        </p>
      </section>
    </div>
  );
}

export function CurrencyTotalBadges({
  totals,
}: {
  totals: { currency: string; netMinor: number }[];
}) {
  if (totals.length === 0) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {totals.map((total) => (
        <Badge key={total.currency} variant="secondary" className="font-normal tabular-nums">
          {formatSignedMinor(total.netMinor, total.currency)}
        </Badge>
      ))}
    </span>
  );
}
