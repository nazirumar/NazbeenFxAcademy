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

/**
 * Homepage — sections 1–11 per the Phase 02 spec; the footer (section 12)
 * lives in the marketing layout.
 */
export default function HomePage() {
  return (
    <>
      {/* 1 — Hero */}
      <HeroSection />
      {/* 2 — Learning philosophy */}
      <PhilosophySection />
      {/* 3 — Learning framework */}
      <FrameworkSection />
      {/* 4 — Featured learning paths */}
      <FeaturedPathsSection />
      {/* 5 — Trading technology */}
      <TechnologyPreviewSection />
      {/* 6 — Platform preview */}
      <PlatformPreviewSection />
      {/* 7 — Risk-first education */}
      <RiskFirstSection />
      {/* 8 — Free learning */}
      <FreeLearningSection />
      {/* 9 — Membership preview */}
      <MembershipPreviewSection />
      {/* 10 — FAQ */}
      <FaqPreviewSection />
      {/* 11 — Final CTA */}
      <CTASection
        headline="Your trading journey starts with understanding the market."
        description="Create a free account to track your learning progress, read the full resource library, and be first in line when courses and practice tools ship."
        primaryLabel="Create Your Account"
        primaryHref="/register"
        secondaryLabel="Explore the Academy"
        secondaryHref="/academy"
      />
    </>
  );
}
