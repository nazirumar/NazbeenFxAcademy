import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { CmsBlockRenderer } from "@/components/cms/cms-blocks";
import { FAQAccordion } from "@/components/marketing/faq-accordion";
import { PageHeader } from "@/components/shared/page-header";
import { FAQ_CATEGORIES, FAQ_ITEMS, faqByCategory } from "@/config/faq-data";
import { getPublishedCmsPage, isCmsEnabled } from "@/modules/cms/service";

const STATIC_DESCRIPTION =
  "Answers about Forex education, courses, memberships, trading tools, risk, payments and account support at Nazbeen Academy.";

/** A published CMS FAQ page overrides the static copy; drafts never do. */
async function activeFaqPage() {
  if (!(await isCmsEnabled())) return null;
  return getPublishedCmsPage("faq");
}

export async function generateMetadata(): Promise<Metadata> {
  const page = await activeFaqPage();
  if (!page) {
    return { title: "Frequently asked questions", description: STATIC_DESCRIPTION, alternates: { canonical: "/faq" } };
  }
  return {
    title: page.seo.title ?? page.title,
    description: page.seo.description ?? STATIC_DESCRIPTION,
    alternates: { canonical: "/faq" },
    ...(page.seo.ogImageAssetId ? { openGraph: { images: [`/api/media/${page.seo.ogImageAssetId}`] } } : {}),
    ...(page.seo.noIndex ? { robots: { index: false, follow: false } } : {}),
  };
}

export default async function FaqPage() {
  const page = await activeFaqPage();
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  // Structured data mirrors exactly the Q&A rendered on this page.
  const items = page
    ? page.blocks.flatMap((block) =>
        block.type === "FAQ" ? block.items.map((item) => ({ question: item.question, answer: item.answer })) : [],
      )
    : FAQ_ITEMS.map((item) => ({ question: item.question, answer: item.answer }));
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
      <script
        type="application/ld+json"
        nonce={nonce}
        // Structured data is generated only from content rendered on this page.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <PageHeader
        crumbs={[{ label: "Home", href: "/" }, { label: "FAQ" }]}
        title={page?.title ?? "Frequently asked questions."}
        description={page ? undefined : "Grouped by topic. Every answer states what is true today."}
      />

      {page ? (
        <div className="mt-10">
          <CmsBlockRenderer blocks={page.blocks} />
        </div>
      ) : (
        <>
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
              const faqItems = faqByCategory(category.id);
              if (faqItems.length === 0) return null;
              return (
                <section key={category.id} id={category.id} className="scroll-mt-24">
                  <h2 className="text-lg font-semibold tracking-tight text-foreground">
                    {category.label}
                  </h2>
                  <div className="mt-5">
                    <FAQAccordion items={faqItems} idPrefix={category.id} />
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}

      <p className="mt-12 text-sm text-muted-foreground">
        Your question is still missing?{" "}
        <Link href="/contact" className="font-medium text-primary underline-offset-4 hover:underline">
          Send it through the contact page
        </Link>{" "}
        — honest questions shape honest product decisions.
      </p>
    </div>
  );
}
