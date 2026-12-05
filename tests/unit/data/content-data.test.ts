import { describe, expect, it } from "vitest";
import {
  RESOURCES,
  RESOURCE_CATEGORIES,
  DEFAULT_RESOURCE_FILTERS,
  filterResources,
  getResourceBySlug,
  getRelatedResources,
} from "@/config/resources-data";
import { TOOL_FEATURES } from "@/config/tools-data";
import { PRICING_PLANS, PRICING_COMPARISON, formatPlanPrice } from "@/config/pricing-data";
import { FAQ_CATEGORIES, FAQ_ITEMS, FEATURED_FAQS } from "@/config/faq-data";

describe("resources data integrity", () => {
  it("has unique article slugs", () => {
    const slugs = RESOURCES.map((article) => article.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("uses valid categories", () => {
    for (const article of RESOURCES) {
      expect(RESOURCE_CATEGORIES).toContain(article.category);
    }
  });

  it("resolves related-article references", () => {
    for (const article of RESOURCES) {
      for (const related of article.relatedSlugs) {
        expect(getResourceBySlug(related), `${article.slug} → ${related}`).toBeDefined();
      }
    }
  });

  it("has non-empty, well-formed article bodies", () => {
    for (const article of RESOURCES) {
      expect(article.blocks.length).toBeGreaterThanOrEqual(4);
      expect(article.readingMinutes).toBeGreaterThan(0);
      for (const block of article.blocks) {
        if (block.type === "list") {
          expect(block.items.length).toBeGreaterThan(0);
        }
        if (block.type === "paragraph" || block.type === "heading" || block.type === "callout") {
          expect(block.text.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it("includes the required sample articles", () => {
    const slugs = RESOURCES.map((article) => article.slug);
    for (const required of [
      "understanding-currency-pairs",
      "what-is-a-pip",
      "position-sizing-works",
      "market-structure-explained",
      "liquidity-explained",
      "fair-value-gap-explained",
      "risk-management-importance",
      "building-a-trading-journal",
    ]) {
      expect(slugs).toContain(required);
    }
  });
});

describe("filterResources", () => {
  it("returns everything with default filters", () => {
    expect(filterResources(RESOURCES, DEFAULT_RESOURCE_FILTERS)).toHaveLength(RESOURCES.length);
  });

  it("filters by category", () => {
    const result = filterResources(RESOURCES, { query: "", category: "Risk Management" });
    expect(result.length).toBeGreaterThan(0);
    expect(result.every((article) => article.category === "Risk Management")).toBe(true);
  });

  it("filters by query", () => {
    const result = filterResources(RESOURCES, { query: "pip", category: "all" });
    expect(result.map((article) => article.slug)).toContain("what-is-a-pip");
  });

  it("returns empty for nonsense queries", () => {
    expect(filterResources(RESOURCES, { query: "zzz-nothing", category: "all" })).toHaveLength(0);
  });

  it("computes related resources without duplicates", () => {
    const article = getResourceBySlug("what-is-a-pip");
    expect(article).toBeDefined();
    const related = getRelatedResources(article as NonNullable<typeof article>);
    const ids = related.map((item) => item.slug);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("tools data integrity", () => {
  it("lists the six required tools", () => {
    expect(TOOL_FEATURES.map((tool) => tool.name)).toEqual([
      "Market Lab",
      "Market Replay",
      "Trading Journal",
      "Risk Calculator",
      "Strategy Lab",
      "AI Trading Tutor",
    ]);
  });

  it("marks every tool honestly (journal, strategy lab and AI tutor ship today)", () => {
    for (const tool of TOOL_FEATURES) {
      expect(tool.benefits.length).toBeGreaterThan(0);
      if (tool.availability === "available") {
        // Available tools must link to a real implementation route.
        expect(tool.href).toMatch(/^\/(tools|dashboard)\//);
      } else {
        expect(tool.availability).toBe("coming-soon");
        expect(tool.href).toBeUndefined();
      }
    }
  });
});

describe("pricing data integrity", () => {
  it("keeps the free plan at $0 and paid plans unpriced", () => {
    const free = PRICING_PLANS.find((plan) => plan.id === "free");
    const pro = PRICING_PLANS.find((plan) => plan.id === "pro");
    const mentorship = PRICING_PLANS.find((plan) => plan.id === "mentorship");
    expect(free?.priceMonthlyUsd).toBe(0);
    // Prices are deliberately not invented.
    expect(pro?.priceMonthlyUsd).toBeNull();
    expect(mentorship?.priceMonthlyUsd).toBeNull();
  });

  it("formats plan prices honestly", () => {
    const free = PRICING_PLANS.find((plan) => plan.id === "free");
    const pro = PRICING_PLANS.find((plan) => plan.id === "pro");
    expect(formatPlanPrice(free!)).toBe("Free");
    // Static copy holds no live price; the DB-backed pricing page does.
    expect(formatPlanPrice(pro!)).toBe("See pricing page");
  });

  it("keeps comparison rows in sync with plan ids", () => {
    for (const row of PRICING_COMPARISON) {
      expect(Object.keys(row).filter((key) => key !== "feature")).toEqual([
        "free",
        "pro",
        "mentorship",
      ]);
    }
  });
});

describe("faq data integrity", () => {
  it("uses valid categories", () => {
    const validIds = FAQ_CATEGORIES.map((category) => category.id);
    for (const item of FAQ_ITEMS) {
      expect(validIds).toContain(item.category);
    }
  });

  it("has no duplicate questions", () => {
    const questions = FAQ_ITEMS.map((item) => item.question);
    expect(new Set(questions).size).toBe(questions.length);
  });

  it("exposes featured items for the homepage preview", () => {
    expect(FEATURED_FAQS.length).toBeGreaterThan(0);
    expect(FEATURED_FAQS.every((item) => item.featured)).toBe(true);
  });

  it("answers every category with at least one item", () => {
    for (const category of FAQ_CATEGORIES) {
      expect(FAQ_ITEMS.filter((item) => item.category === category.id).length).toBeGreaterThan(0);
    }
  });
});
