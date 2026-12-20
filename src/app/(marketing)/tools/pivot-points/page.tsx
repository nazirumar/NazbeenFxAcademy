import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { PivotPointCalculator } from "@/components/tools/pivot-point-calculator";

export const metadata: Metadata = {
  title: "Pivot point calculator — Nazbeen Academy",
  description: "Calculate classic floor pivot, support, and resistance levels from prior high, low, and close values you supply.",
  alternates: { canonical: "/tools/pivot-points" },
};

export default function PivotPointsPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader
        title="Pivot point calculator"
        description="Calculate classic floor pivot levels from the prior period high, low, and close. You supply the values; the tool shows the formula and levels."
        crumbs={[{ label: "Home", href: "/" }, { label: "Trading tools", href: "/tools" }, { label: "Pivot points" }]}
      />
      <div className="mt-8"><PivotPointCalculator /></div>
    </div>
  );
}
