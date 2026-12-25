import { HeroSection } from "@/components/marketing/hero";
import { PhilosophySection } from "@/components/marketing/philosophy";
import { FrameworkSection } from "@/components/marketing/framework";
import { FeaturedPathsSection } from "@/components/marketing/featured-paths";
import { TechnologyPreviewSection } from "@/components/marketing/technology-preview";
import { PlatformPreviewSection } from "@/components/marketing/platform-preview";
import { RiskFirstSection } from "@/components/marketing/risk-first";
import { FreeLearningSection } from "@/components/marketing/free-learning";
import { MembershipPreviewSection } from "@/components/marketing/membership-preview";
import { FaqPreviewSection } from "@/components/marketing/faq-preview";
import { CTASection } from "@/components/marketing/cta-section";
import { HomeCmsRenderer } from "@/components/cms/home-cms";
import { getPublishedCmsPage, isCmsEnabled } from "@/modules/cms/service";
import type { CmsBlock } from "@/modules/cms/schemas";

function StaticHome() {
  return (
    <>
      <HeroSection />
      <PhilosophySection />
      <FrameworkSection />
      <FeaturedPathsSection />
      <TechnologyPreviewSection />
      <PlatformPreviewSection />
      <RiskFirstSection />
      <FreeLearningSection />
      <MembershipPreviewSection />
      <FaqPreviewSection />
      <CTASection
        headline="Your trading journey starts with understanding the market."
        description="Create a free account to track your learning progress, use the journal and strategy lab, and read the full resource library."
        primaryLabel="Create Your Account"
        primaryHref="/register"
        secondaryLabel="Explore the Academy"
        secondaryHref="/academy"
      />
    </>
  );
}

/**
 * Homepage. When CMS is enabled and a published `home` page exists, its
 * validated blocks are rendered. Otherwise the reviewed static homepage is used.
 * DB failures fall back to static content.
 */
export default async function HomePage() {
  let cmsBlocks: CmsBlock[] | null = null;
  try {
    if (await isCmsEnabled()) {
      const page = await getPublishedCmsPage("home");
      if (page) cmsBlocks = page.blocks;
    }
  } catch {
    // fall back to static homepage
  }
  if (cmsBlocks) return <HomeCmsRenderer blocks={cmsBlocks} />;
  return <StaticHome />;
}
