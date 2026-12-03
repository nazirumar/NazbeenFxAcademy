import { CandlestickChart } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { requireAuthenticatedUser } from "@/lib/authorization";

export default async function MarketReplayPage() {
  await requireAuthenticatedUser("/dashboard/market-replay");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Market Replay"
        description="Session-level practice replay — realistic mechanics, no real money."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Market Replay" }]}
      />
      <EmptyState
        icon={CandlestickChart}
        title="Market Replay is under construction"
        description="It will let you replay practice sessions with defined position size, stop and target on historical markets, and log every execution to your journal. Practice results are clearly separated from any real trading you may do elsewhere."
        note="Phase 04 of the roadmap. No simulated or real P&L is displayed until then."
      />
    </div>
  );
}
