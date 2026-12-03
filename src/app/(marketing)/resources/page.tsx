import type { Metadata } from "next";
import { ResourceLibrary } from "@/components/marketing/resource-library";
import { PageHeader } from "@/components/shared/page-header";
import { RESOURCES, RESOURCE_CATEGORIES } from "@/config/resources-data";

export const metadata: Metadata = {
  title: "Free learning resources",
  description:
    "Free Forex education articles from Nazbeen Academy: currency pairs, pips, market structure, liquidity, Smart Money Concepts, position sizing and trading journals.",
  alternates: { canonical: "/resources" },
};

export default function ResourcesPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      <PageHeader
        crumbs={[{ label: "Home", href: "/" }, { label: "Resources" }]}
        title="Free learning resources."
        description="Original educational articles on the basics, market structure, liquidity and risk — open to everyone, no account required. Education only, never financial advice."
      />
      <div className="pt-10">
        <ResourceLibrary articles={RESOURCES} categories={RESOURCE_CATEGORIES} />
      </div>
    </div>
  );
}
