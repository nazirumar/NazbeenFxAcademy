import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { PositionSizeCalculator } from "@/components/tools/position-size-calculator";
import { getCurrentUser } from "@/lib/authorization";

export const metadata: Metadata = {
  title: "Position size calculator — Nazbeen Academy",
  description:
    "Size a Forex position from your risk budget, stop-loss distance and instrument specification — with quote-to-account currency conversion you supply. Educational estimates only.",
  alternates: { canonical: "/tools/position-size" },
};

export default async function PositionSizePage() {
  const user = await getCurrentUser();
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader
        title="Position size calculator"
        description="How large can the position be so that hitting the stop loses exactly your risk budget? The engine converts the monetary value of your stop into lots using the instrument's pip value in your account currency."
        crumbs={[{ label: "Home", href: "/" }, { label: "Trading tools", href: "/tools" }, { label: "Position size" }]}
      />
      <div className="mt-8">
        <PositionSizeCalculator authenticated={user !== null} />
      </div>
    </div>
  );
}
