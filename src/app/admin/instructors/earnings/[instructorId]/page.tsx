import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { EarningsStatementView } from "@/components/instructors/earnings-statement";
import { requireMinimumRole } from "@/lib/authorization";
import { getEarningsStatement, isEarningsPeriod } from "@/modules/instructors/earnings";

export const metadata = { title: "Instructor statement — Admin" };

export default async function AdminInstructorStatementPage(
  props: PageProps<"/admin/instructors/earnings/[instructorId]">,
) {
  const admin = await requireMinimumRole("ADMIN", "/admin/instructors/earnings");
  const [{ instructorId }, searchParams] = await Promise.all([props.params, props.searchParams]);
  const requested = typeof searchParams.period === "string" ? searchParams.period : undefined;

  const result = await getEarningsStatement(admin, {
    instructorId,
    period: isEarningsPeriod(requested) ? requested : undefined,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          result.ok ? `${result.data.instructor.displayName} — earnings` : "Earnings statement"
        }
        description="Read-only view of the instructor's calculated compensation statement. Record management stays under compensation agreements."
        crumbs={[
          { label: "Admin", href: "/admin" },
          { label: "Instructors", href: "/admin/instructors" },
          { label: "Earnings", href: "/admin/instructors/earnings" },
          { label: result.ok ? result.data.instructor.displayName : "Statement" },
        ]}
      />
      {result.ok ? (
        <EarningsStatementView
          instructor={result.data.instructor}
          statement={result.data.statement}
          csvHref={`/api/instructor/earnings/${result.data.statement.period}?instructorId=${encodeURIComponent(
            result.data.instructor.id,
          )}`}
        />
      ) : (
        <div className="bg-surface rounded-xl border border-border p-4 text-sm text-muted-foreground">
          <p>{result.message}</p>
          <Link
            href="/admin/instructors/earnings"
            className="mt-2 inline-block text-primary underline-offset-4 hover:underline"
          >
            Back to instructor earnings
          </Link>
        </div>
      )}
    </div>
  );
}
