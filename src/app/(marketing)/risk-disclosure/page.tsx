import type { Metadata } from "next";
import { LegalDocumentView } from "@/components/marketing/legal-document-view";
import { LEGAL_DOCUMENTS } from "@/config/legal-content";
import { SITE } from "@/config/site";

export const metadata: Metadata = {
  title: "Forex Risk Disclosure",
  description:
    "The material risks of trading foreign exchange: leverage, drawdowns, the line between education and advice, and why simulated results do not predict live performance.",
  alternates: { canonical: "/risk-disclosure" },
};

export default function RiskDisclosurePage() {
  return (
    <>
      <LegalDocumentView
        document={LEGAL_DOCUMENTS["risk-disclosure"]}
        related={[
          { label: "Terms of service", href: "/terms" },
          { label: "Risk-first education", href: "/#learning-paths" },
        ]}
      />
      <p className="mx-auto -mt-8 max-w-3xl px-4 pb-16 text-xs leading-relaxed text-muted-foreground sm:px-6">
        {SITE.riskDisclaimer}
      </p>
    </>
  );
}
