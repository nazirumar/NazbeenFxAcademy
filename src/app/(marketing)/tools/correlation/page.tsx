import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { CorrelationCalculator } from "@/components/tools/correlation-calculator";

export const metadata: Metadata = {
  title: "Currency correlation calculator — Nazbeen Academy",
  description: "Calculate Pearson correlation from two number series you provide. No market data is fetched or invented.",
  alternates: { canonical: "/tools/correlation" },
};

export default function CorrelationPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader
        title="Currency correlation calculator"
        description="Measure linear correlation between two number series you provide (for example aligned closing prices/returns). The tool does not fetch market data and does not treat correlation as a signal."
        crumbs={[{ label: "Home", href: "/" }, { label: "Trading tools", href: "/tools" }, { label: "Correlation" }]}
      />
      <div className="mt-8"><CorrelationCalculator /></div>
    </div>
  );
}
