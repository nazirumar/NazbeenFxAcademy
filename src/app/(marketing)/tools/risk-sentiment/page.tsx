import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { RiskSentimentMeter } from "@/components/tools/risk-sentiment-meter";

export const metadata: Metadata = {
  title: "Risk-on / risk-off meter — Nazbeen Academy",
  description: "Educational checklist that scores risk-on/risk-off based on indicator states you select. No live sentiment data or trading signals.",
  alternates: { canonical: "/tools/risk-sentiment" },
};

export default function RiskSentimentPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader
        title="Risk-on / risk-off meter"
        description="An educational checklist. Select the current state of common risk indicators you observe and the tool calculates a transparent score from your inputs. It does not fetch live data and is not a trading signal."
        crumbs={[{ label: "Home", href: "/" }, { label: "Trading tools", href: "/tools" }, { label: "Risk-on / risk-off" }]}
      />
      <div className="mt-8"><RiskSentimentMeter /></div>
    </div>
  );
}
