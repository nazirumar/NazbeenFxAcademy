import { PageHeader } from "@/components/shared/page-header";
import { EarningsStatementView } from "@/components/instructors/earnings-statement";
import { requireMinimumRole } from "@/lib/authorization";
import { getEarningsStatement, isEarningsPeriod } from "@/modules/instructors/earnings";

export const metadata = { title: "Earnings statements — Instructor" };

export default async function InstructorEarningsPage(props: PageProps<"/instructor/earnings">) {
  const user = await requireMinimumRole("INSTRUCTOR", "/instructor/earnings");
  const searchParams = await props.searchParams;
  const requested = typeof searchParams.period === "string" ? searchParams.period : undefined;

  const result = await getEarningsStatement(user, {
    period: isEarningsPeriod(requested) ? requested : undefined,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Earnings statements"
        description="Your calculated compensation by month, derived from verified membership payments and recorded adjustments. These are statements — not payouts: no funds are transferred here and no bank details are stored."
        crumbs={[{ label: "Instructor", href: "/instructor" }, { label: "Earnings" }]}
      />
      {result.ok ? (
        <EarningsStatementView
          instructor={result.data.instructor}
          statement={result.data.statement}
          csvHref={`/api/instructor/earnings/${result.data.statement.period}`}
        />
      ) : (
        <p className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          {result.message}
        </p>
      )}
    </div>
  );
}
