import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { LEGAL_REVIEW_BANNER, type LegalDocument } from "@/config/legal-content";

/** Shared renderer for the legal documents (terms / privacy / risk). */
export function LegalDocumentView({
  document: doc,
  related,
}: {
  document: LegalDocument;
  related?: readonly { label: string; href: string }[];
}) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <PageHeader
        crumbs={[{ label: "Home", href: "/" }, { label: doc.title }]}
        title={doc.title}
        description={doc.description}
      />

      <p
        role="note"
        className="mt-8 flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm leading-relaxed text-foreground"
      >
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
        {LEGAL_REVIEW_BANNER}
      </p>

      <p className="mt-6 text-sm leading-relaxed text-muted-foreground">{doc.intro}</p>

      <div className="mt-8 space-y-8">
        {doc.sections.map((section) => (
          <section key={section.id} id={section.id} className="scroll-mt-24">
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              {section.heading}
            </h2>
            <div className="mt-3 space-y-3">
              {section.paragraphs.map((paragraph) => (
                <p
                  key={paragraph.slice(0, 40)}
                  className="text-sm leading-relaxed text-muted-foreground"
                >
                  {paragraph}
                </p>
              ))}
              {section.list ? (
                <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
                  {section.list.map((item) => (
                    <li key={item} className="leading-relaxed">
                      {item}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </section>
        ))}
      </div>

      {related && related.length > 0 ? (
        <div className="mt-12 flex flex-wrap gap-3 border-t border-border pt-6 text-sm">
          {related.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              {link.label}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}
