import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CmsBlockRenderer } from "@/components/cms/cms-blocks";
import { PageHeader } from "@/components/shared/page-header";
import { getPublicMediaAsset, getPublishedCmsPage, isCmsEnabled } from "@/modules/cms/service";

export async function generateMetadata({ params }: PageProps<"/pages/[key]">): Promise<Metadata> {
  if (!(await isCmsEnabled())) return {};
  const { key } = await params;
  const page = await getPublishedCmsPage(key);
  if (!page) return {};
  const ogAsset = page.seo.ogImageAssetId ? await getPublicMediaAsset(page.seo.ogImageAssetId) : null;
  return {
    title: page.seo.title ?? page.title,
    description: page.seo.description,
    alternates: { canonical: page.seo.canonicalPath ?? `/pages/${page.key}` },
    ...(ogAsset ? { openGraph: { images: [`/api/media/${ogAsset.id}`] } } : {}),
    ...(page.seo.noIndex ? { robots: { index: false, follow: false } } : {}),
  };
}

export default async function CmsPublicPage({ params }: PageProps<"/pages/[key]">) {
  if (!(await isCmsEnabled())) notFound();
  const { key } = await params;
  const page = await getPublishedCmsPage(key);
  if (!page) notFound();

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
      <PageHeader
        crumbs={[{ label: "Home", href: "/" }, { label: page.title }]}
        title={page.title}
      />
      <div className="mt-10">
        <CmsBlockRenderer blocks={page.blocks} />
      </div>
    </div>
  );
}
