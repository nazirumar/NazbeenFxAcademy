import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { GainLossCalculator } from "@/components/tools/gain-loss-calculator";

export const metadata: Metadata = {
  title: "Gain & loss percentage calculator — Nazbeen Academy",
  description: "Calculate percentage gain or loss from starting and ending values. Arithmetic only; no prices fetched.",
  alternates: { canonical: "/tools/gain-loss" },
};

export default function GainLossPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader
        title="Gain &amp; loss percentage calculator"
        description="Calculate percentage change between a starting and ending value. The result is plain arithmetic on the numbers you enter."
        crumbs={[{ label: "Home", href: "/" }, { label: "Trading tools", href: "/tools" }, { label: "Gain & loss %" }]}
      />
      <div className="mt-8"><GainLossCalculator /></div>
    </div>
  );
}
