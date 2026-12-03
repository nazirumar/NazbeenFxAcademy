import { LibraryBig } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { requireAuthenticatedUser } from "@/lib/authorization";

export default async function StrategyLibraryPage() {
  await requireAuthenticatedUser("/dashboard/strategies");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Strategy Library"
        description="Documented playbooks with explicit rules: entry, risk, invalidation."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Strategy Library" }]}
      />
      <EmptyState
        icon={LibraryBig}
        title="No strategies published yet"
        description="The library will hold written playbooks — each with defined entry criteria, risk parameters and invalidation rules — so simulator drills test the same idea every time. Academy-authored strategies arrive with the course engine; personal strategies arrive with the journal."
        note="Nothing here is a trade recommendation. Strategies are practice scaffolding."
      />
    </div>
  );
}
