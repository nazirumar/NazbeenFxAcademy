import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { CurrencyConverter } from "@/components/tools/currency-converter";

export const metadata: Metadata = {
  title: "Currency converter — Nazbeen Academy",
  description: "Convert an amount using an exchange rate you provide. No live rates are fetched or invented.",
  alternates: { canonical: "/tools/currency-converter" },
};

export default function CurrencyConverterPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader
        title="Currency converter"
        description="Convert between currencies using a rate you supply. This tool does not fetch live market rates, so the result is only as accurate as the rate you enter."
        crumbs={[{ label: "Home", href: "/" }, { label: "Trading tools", href: "/tools" }, { label: "Currency converter" }]}
      />
      <div className="mt-8"><CurrencyConverter /></div>
    </div>
  );
}
