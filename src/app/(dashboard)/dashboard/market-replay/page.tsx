import { PageHeader } from "@/components/shared/page-header";
import { MarketReplayRunner } from "@/components/tools/market-replay-runner";
import { requireAuthenticatedUser } from "@/lib/authorization";

export const metadata = { title: "Market Replay — Nazbeen Academy" };

/**
 * Market Replay — practice execution against frozen historical EUR/USD bars.
 * Simulated balance only; results are clearly practice and never real trading.
 */
export default async function MarketReplayPage() {
  await requireAuthenticatedUser("/dashboard/market-replay");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Market Replay"
        description="Step through real historical EUR/USD bars, take simulated long or short trades with a stop and target, and review practice P&L. Practice balance only — never real money."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Market Replay" }]}
      />
      <MarketReplayRunner />
    </div>
  );
}
