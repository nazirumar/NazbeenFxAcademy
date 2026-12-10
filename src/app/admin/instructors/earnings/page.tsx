import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { CurrencyTotalBadges } from "@/components/instructors/earnings-statement";
import { requireMinimumRole } from "@/lib/authorization";
import { listInstructorEarningsOverview } from "@/modules/instructors/earnings";

export const metadata = { title: "Instructor earnings — Admin" };

const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export default async function AdminInstructorEarningsPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/instructors/earnings");
  const result = await listInstructorEarningsOverview(admin);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Instructor earnings"
        description="Calculated compensation by instructor, derived from verified membership payments and recorded adjustments. Statements are informational — the platform does not execute payouts or store bank details."
        crumbs={[
          { label: "Admin", href: "/admin" },
          { label: "Instructors", href: "/admin/instructors" },
          { label: "Earnings" },
        ]}
      />
      {result.ok ? (
        result.data.length > 0 ? (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[720px] text-sm">
              <caption className="sr-only">Instructors with compensation agreements</caption>
              <thead className="bg-surface text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Instructor
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Agreements
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Records
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    All-time net
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Last record
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Statement
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.data.map((row) => (
                  <tr key={row.instructor.id} className="border-t border-border">
                    <td className="px-3 py-2 align-top">
                      <span className="font-medium">{row.instructor.displayName}</span>
                      <span className="block text-xs text-muted-foreground">
                        {row.instructor.email}
                      </span>
                    </td>
                    <td className="px-3 py-2 align-top tabular-nums">{row.agreementCount}</td>
                    <td className="px-3 py-2 align-top tabular-nums">{row.recordCount}</td>
                    <td className="px-3 py-2 align-top">
                      <CurrencyTotalBadges totals={row.totals} />
                    </td>
                    <td className="px-3 py-2 align-top text-xs text-muted-foreground">
                      {row.lastRecordAt ? dateFormatter.format(row.lastRecordAt) : "—"}
                    </td>
                    <td className="px-3 py-2 text-right align-top">
                      <Link
                        href={`/admin/instructors/earnings/${row.instructor.id}`}
                        className="text-sm font-medium text-primary underline-offset-4 hover:underline"
                      >
                        View statement
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="bg-surface rounded-xl border border-border p-4 text-sm text-muted-foreground">
            No compensation agreements are configured yet. Create one under{" "}
            <Link
              href="/admin/mentorship/agreements"
              className="text-primary underline-offset-4 hover:underline"
            >
              Mentorship → Agreements
            </Link>
            , then compute its records to populate earnings statements.
          </p>
        )
      ) : (
        <p className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          {result.message}
        </p>
      )}
      <section className="bg-surface rounded-xl border border-border p-4 text-xs text-muted-foreground">
        <p className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="font-normal">
            Not a payout
          </Badge>
          Statements group calculation records by UTC month; payment-based records use the verified
          payment date. Amounts in different currencies are never combined.
        </p>
      </section>
    </div>
  );
}
