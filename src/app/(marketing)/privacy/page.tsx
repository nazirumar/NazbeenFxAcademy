import type { Metadata } from "next";
import { LegalDocumentView } from "@/components/marketing/legal-document-view";
import { LEGAL_DOCUMENTS } from "@/config/legal-content";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How Nazbeen Academy collects, uses and protects personal data, and the rights you have over it.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalDocumentView
      document={LEGAL_DOCUMENTS.privacy}
      related={[
        { label: "Terms of service", href: "/terms" },
        { label: "Contact", href: "/contact" },
      ]}
    />
  );
}
