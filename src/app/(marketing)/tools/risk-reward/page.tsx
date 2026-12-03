import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { RiskRewardCalculator } from "@/components/tools/risk-reward-calculator";
import { getCurrentUser } from "@/lib/authorization";

export const metadata: Metadata = {
  title: "Risk/reward calculator — Nazbeen Academy",
  description:
    "Ratio, break-even win rate and monetary outcomes for a planned trade — direction-aware, with costs-excluded estimates clearly labeled.",
  alternates: { canonical: "/tools/risk-reward" },
};

export default async function RiskRewardPage() {
  const user = await getCurrentUser();
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader
        title="Risk / reward calculator"
        description="Before you place a trade: what do you risk, what do you target, and what win rate does break-even require — before spreads, commissions, slippage and swaps?"
        crumbs={[{ label: "Home", href: "/" }, { label: "Trading tools", href: "/tools" }, { label: "Risk / reward" }]}
      />
      <div className="mt-8">
        <RiskRewardCalculator authenticated={user !== null} />
      </div>
    </div>
  );
}
