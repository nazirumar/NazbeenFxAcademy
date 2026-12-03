import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { PipCalculator } from "@/components/tools/pip-calculator";
import { getCurrentUser } from "@/lib/authorization";

export const metadata: Metadata = {
  title: "Pip & lot calculator — Nazbeen Academy",
  description:
    "Pip, point and tick values per instrument: standard pairs, JPY quotes and configurable metals — never assuming one universal contract size.",
  alternates: { canonical: "/tools/pip-calculator" },
};

export default async function PipCalculatorPage() {
  const user = await getCurrentUser();
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader
        title="Pip &amp; lot calculator"
        description="What is one pip worth on this instrument, in your account currency, at your lot size? Specifications are configurable reference assumptions — override anything your broker defines differently."
        crumbs={[{ label: "Home", href: "/" }, { label: "Trading tools", href: "/tools" }, { label: "Pip &amp; lot" }]}
      />
      <div className="mt-8">
        <PipCalculator authenticated={user !== null} />
      </div>
    </div>
  );
}
