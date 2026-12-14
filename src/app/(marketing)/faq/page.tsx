import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { FAQAccordion } from "@/components/marketing/faq-accordion";
import { PageHeader } from "@/components/shared/page-header";
import { FAQ_CATEGORIES, FAQ_ITEMS, faqByCategory } from "@/config/faq-data";

export const metadata: Metadata = {
  title: "Frequently asked questions",
  description:
    "Answers about Forex education, courses, memberships, trading tools, risk, payments and account support at Nazbeen Academy.",
  alternates: { canonical: "/faq" },
};

export default async function FaqPage() {
  // Accurate Q&A structured data — every answer states what is true today.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ_ITEMS.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
      <script
        type="application/ld+json"
        nonce={nonce}
        // Structured data is static and generated from reviewed content.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <PageHeader
        crumbs={[{ label: "Home", href: "/" }, { label: "FAQ" }]}
        title="Frequently asked questions."
        description="Grouped by topic. Every answer states what is true today."
      />

      <nav aria-label="FAQ topics" className="mt-8 flex flex-wrap gap-2">
        {FAQ_CATEGORIES.map((category) => (
          <a
            key={category.id}
            href={`#${category.id}`}
            className="rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {category.label}
          </a>
        ))}
      </nav>

      <div className="mt-10 space-y-12">
        {FAQ_CATEGORIES.map((category) => {
          const items = faqByCategory(category.id);
          if (items.length === 0) return null;
          return (
            <section key={category.id} id={category.id} className="scroll-mt-24">
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                {category.label}
              </h2>
              <div className="mt-5">
                <FAQAccordion items={items} idPrefix={category.id} />
              </div>
            </section>
          );
        })}
      </div>

      <p className="mt-12 text-sm text-muted-foreground">
        Your question is still missing?{" "}
        <Link
          href="/contact"
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          Send it through the contact page
        </Link>{" "}
        — honest questions shape honest product decisions.
      </p>
    </div>
  );
}
