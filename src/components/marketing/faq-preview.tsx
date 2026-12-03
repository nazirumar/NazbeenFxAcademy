import Link from "next/link";
import { SectionHeading } from "@/components/marketing/section-heading";
import { FAQAccordion } from "@/components/marketing/faq-accordion";
import { FEATURED_FAQS } from "@/config/faq-data";

export function FaqPreviewSection() {
  return (
    <section id="faq" className="scroll-mt-20 border-t border-border">
      <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 sm:py-20">
        <SectionHeading
          eyebrow="FAQ"
          title="Straight answers"
          description="If a question is missing, it probably deserves a more honest product decision from us first."
        />
        <div className="mt-10">
          <FAQAccordion items={FEATURED_FAQS} idPrefix="home" />
        </div>
        <p className="mt-6 text-center text-sm text-muted-foreground">
          More questions?{" "}
          <Link href="/faq" className="font-medium text-primary underline-offset-4 hover:underline">
            Browse the full FAQ
          </Link>
          .
        </p>
      </div>
    </section>
  );
}
