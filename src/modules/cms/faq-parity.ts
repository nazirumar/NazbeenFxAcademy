import { FAQ_CATEGORIES, FAQ_ITEMS } from "@/config/faq-data";
import { cmsPageSchema, type CmsPageInput } from "@/modules/cms/schemas";

/**
 * Parity-only migration helper: converts the reviewed static FAQ content into
 * valid CMS block input. It invents nothing and never overwrites an existing
 * page — an admin imports it as a DRAFT, reviews it, then publishes.
 */
export const FAQ_CMS_KEY = "faq";

export function buildFaqCmsInput(): CmsPageInput {
  const blocks = FAQ_CATEGORIES.map((category) => ({
    type: "FAQ" as const,
    heading: category.label,
    items: FAQ_ITEMS.filter((item) => item.category === category.id).map((item) => ({
      question: item.question,
      answer: item.answer,
    })),
  })).filter((block) => block.items.length > 0);

  return cmsPageSchema.parse({
    key: FAQ_CMS_KEY,
    title: "Frequently asked questions",
    status: "DRAFT",
    seo: {
      title: "Frequently asked questions",
      description:
        "Answers about Forex education, courses, memberships, trading tools, risk, payments and account support at Nazbeen Academy.",
      canonicalPath: "/faq",
      noIndex: false,
    },
    blocks,
  });
}
