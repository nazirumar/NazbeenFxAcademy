import { PageHeader } from "@/components/shared/page-header";
import { MarketLabRunner } from "@/components/tools/market-lab-runner";
import { requireAuthenticatedUser } from "@/lib/authorization";

export const metadata = { title: "Market Lab — Nazbeen Academy" };

/**
 * Market Lab — real historical EUR/USD snapshots for bar-by-bar analysis
 * drills. Aligned with the marketing promise: hide the future, record your read,
 * compare it with what actually happened. No money involved.
 */
export default async function MarketLabPage() {
  await requireAuthenticatedUser("/dashboard/market-lab");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Market Lab"
        description="Scrub real historical EUR/USD price action bar by bar with the future hidden. Record your read of the market, then check it against what actually happened."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Market Lab" }]}
      />
      <MarketLabRunner />
    </div>
  );
}
