import type { Metadata } from "next";
import { CmsBlockRenderer } from "@/components/cms/cms-blocks";
import { ResourceLibrary } from "@/components/marketing/resource-library";
import { PageHeader } from "@/components/shared/page-header";
import { RESOURCES, RESOURCE_CATEGORIES } from "@/config/resources-data";
import { getPublishedCmsPage, isCmsEnabled } from "@/modules/cms/service";

const STATIC_DESCRIPTION =
  "Free Forex education articles from Nazbeen Academy: currency pairs, pips, market structure, liquidity, Smart Money Concepts, position sizing and trading journals.";

async function activeResourcesPage() {
  if (!(await isCmsEnabled())) return null;
  return getPublishedCmsPage("resources");
}

export async function generateMetadata(): Promise<Metadata> {
  const page = await activeResourcesPage();
  if (!page) {
    return { title: "Free learning resources", description: STATIC_DESCRIPTION, alternates: { canonical: "/resources" } };
  }
  return {
    title: page.seo.title ?? page.title,
    description: page.seo.description ?? STATIC_DESCRIPTION,
    alternates: { canonical: "/resources" },
    ...(page.seo.ogImageAssetId ? { openGraph: { images: [`/api/media/${page.seo.ogImageAssetId}`] } } : {}),
    ...(page.seo.noIndex ? { robots: { index: false, follow: false } } : {}),
  };
}

export default async function ResourcesPage() {
  const page = await activeResourcesPage();
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      {page ? (
        <>
          <PageHeader crumbs={[{ label: "Home", href: "/" }, { label: "Resources" }]} title={page.title} />
          <div className="mt-10">
            <CmsBlockRenderer blocks={page.blocks} />
          </div>
        </>
      ) : (
        <PageHeader
          crumbs={[{ label: "Home", href: "/" }, { label: "Resources" }]}
          title="Free learning resources."
          description="Original educational articles on the basics, market structure, liquidity and risk - open to everyone, no account required. Education only, never financial advice."
        />
      )}
      <div className="pt-10">
        <ResourceLibrary articles={RESOURCES} categories={RESOURCE_CATEGORIES} />
      </div>
    </div>
  );
}
