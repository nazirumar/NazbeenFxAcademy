import type { Metadata } from "next";
import { LegalDocumentView } from "@/components/marketing/legal-document-view";
import { LEGAL_DOCUMENTS } from "@/config/legal-content";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "The terms governing use of the Nazbeen Academy platform.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <LegalDocumentView
      document={LEGAL_DOCUMENTS.terms}
      related={[
        { label: "Privacy policy", href: "/privacy" },
        { label: "Risk disclosure", href: "/risk-disclosure" },
      ]}
    />
  );
}
