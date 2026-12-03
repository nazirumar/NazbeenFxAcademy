import { ChartLine } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { requireAuthenticatedUser } from "@/lib/authorization";

export default async function MarketLabPage() {
  await requireAuthenticatedUser("/dashboard/market-lab");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Market Lab"
        description="Historical market replay for bar-by-bar analysis drills."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Market Lab" }]}
      />
      <EmptyState
        icon={ChartLine}
        title="Market Lab opens with the replay engine"
        description="When it ships you will be able to scrub historical price action bar by bar, hide the future, record your read of the market, and then compare it with what happened — deliberate practice for analysis, with no live money involved."
        note="Market data licensing is being evaluated; no market data is available in this phase."
      />
    </div>
  );
}
