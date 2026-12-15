/**
 * Central map for the manually generated brand visual suite.
 *
 * Every value points at an optimized WebP under `public/images`. Next.js Image
 * serves AVIF automatically for browsers that support it (see next.config.ts).
 * High-resolution SVG/PNG originals live under `assets/visual-sources`.
 */

export const HERO_IMAGES = {
  desktop: "/images/hero/academy-hero.webp",
  mobile: "/images/hero/academy-hero-mobile.webp",
} as const;

export const COURSE_COVERS: Readonly<Record<string, string>> = {
  "forex-foundations": "/images/courses/forex-foundations.webp",
  "price-action-mastery": "/images/courses/price-action-mastery.webp",
  "smart-money-concepts": "/images/courses/smart-money-concepts.webp",
  "ict-concepts": "/images/courses/ict-concepts.webp",
  "risk-management-essentials": "/images/courses/risk-management.webp",
  "strategy-development-lab": "/images/courses/strategy-development.webp",
  // Alternate slugs used by standalone seeds and future transforms.
  "risk-management": "/images/courses/risk-management.webp",
  "strategy-development": "/images/courses/strategy-development.webp",
};

export const RESOURCE_IMAGES: Readonly<Record<string, string>> = {
  "understanding-currency-pairs": "/images/resources/forex-fundamentals.webp",
  "what-is-a-pip": "/images/resources/forex-fundamentals.webp",
  "position-sizing-works": "/images/resources/risk-management.webp",
  "market-structure-explained": "/images/resources/market-structure.webp",
  "liquidity-explained": "/images/resources/liquidity-concepts.webp",
  "fair-value-gap-explained": "/images/resources/fair-value-gaps.webp",
  "risk-management-importance": "/images/resources/risk-management.webp",
  "building-a-trading-journal": "/images/resources/trading-psychology.webp",
};

export const FEATURE_IMAGES = {
  aiTutor: "/images/features/ai-forex-tutor.webp",
  tradingJournal: "/images/features/trading-journal.webp",
  learningRoadmap: "/images/features/learning-roadmap.webp",
  liveLearning: "/images/features/live-learning.webp",
} as const;

export const TOOL_IMAGES: Readonly<Record<string, string>> = {
  "trading-journal": FEATURE_IMAGES.tradingJournal,
  "ai-trading-tutor": FEATURE_IMAGES.aiTutor,
};

export const BRAND_IMAGES = {
  logo: "/images/brand/nazbeen-logo-primary.webp",
  mark: "/images/brand/nazbeen-mark.webp",
  pattern: "/images/brand/brand-pattern.webp",
} as const;

export const SOCIAL_IMAGES = {
  openGraph: "/images/social/nazbeen-og.webp",
  promo: "/images/social/academy-promo-banner.webp",
} as const;
