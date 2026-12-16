import type { Metadata } from "next";
import Link from "next/link";
import { Clock, Mail, MessageSquare, ShieldCheck } from "lucide-react";
import { CmsBlockRenderer } from "@/components/cms/cms-blocks";
import { ContactForm } from "@/components/forms/contact-form";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { getPublishedCmsPage, isCmsEnabled } from "@/modules/cms/service";

const STATIC_DESCRIPTION =
  "Contact Nazbeen Academy: questions about courses, memberships, tools, technical issues or account support.";

async function activeContactPage() {
  if (!(await isCmsEnabled())) return null;
  return getPublishedCmsPage("contact");
}

export async function generateMetadata(): Promise<Metadata> {
  const page = await activeContactPage();
  if (!page) {
    return { title: "Contact", description: STATIC_DESCRIPTION, alternates: { canonical: "/contact" } };
  }
  return {
    title: page.seo.title ?? page.title,
    description: page.seo.description ?? STATIC_DESCRIPTION,
    alternates: { canonical: "/contact" },
    ...(page.seo.ogImageAssetId ? { openGraph: { images: [`/api/media/${page.seo.ogImageAssetId}`] } } : {}),
    ...(page.seo.noIndex ? { robots: { index: false, follow: false } } : {}),
  };
}

const expectations = [
  {
    icon: Clock,
    title: "Response time",
    body: "Every message is recorded immediately. Replies depend on operator availability - there is no guaranteed response window, and no message is silently discarded.",
  },
  {
    icon: Mail,
    title: "What happens to your message",
    body: "Every submission is saved to the academy inbox immediately. When email delivery is configured the operator is also notified by email - either way, your message is kept and readable by the team.",
  },
  {
    icon: ShieldCheck,
    title: "Privacy",
    body: "We use your details only to reply to your inquiry. See the privacy policy for how this platform handles data.",
  },
  {
    icon: MessageSquare,
    title: "Faster answers",
    body: "Many questions are answered in the FAQ - memberships, payments, tools and risk are covered there.",
  },
] as const;

export default async function ContactPage() {
  const page = await activeContactPage();
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      {page ? (
        <>
          <PageHeader crumbs={[{ label: "Home", href: "/" }, { label: "Contact" }]} title={page.title} />
          <div className="mt-10">
            <CmsBlockRenderer blocks={page.blocks} />
          </div>
        </>
      ) : (
        <PageHeader
          crumbs={[{ label: "Home", href: "/" }, { label: "Contact" }]}
          title="Contact the academy."
          description="Questions about courses, memberships, tools or your account - send them here. Every field is validated and every submission is recorded."
        />
      )}

      <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_20rem]">
        <Card>
          <CardContent className="p-6 sm:p-8">
            <ContactForm />
          </CardContent>
        </Card>

        <aside className="space-y-4">
          {expectations.map(({ icon: Icon, title, body }) => (
            <Card key={title}>
              <CardContent className="space-y-2 p-5">
                <span className="flex size-9 items-center justify-center rounded-lg bg-primary/12 text-primary">
                  <Icon className="size-4.5" aria-hidden="true" />
                </span>
                <h2 className="text-sm font-semibold text-foreground">{title}</h2>
                <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
              </CardContent>
            </Card>
          ))}
          <p className="px-1 text-xs text-muted-foreground">
            Related:{" "}
            <Link
              href="/faq"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              FAQ
            </Link>{" "}
            &middot;{" "}
            <Link
              href="/risk-disclosure"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Risk disclosure
            </Link>
          </p>
        </aside>
      </div>
    </div>
  );
}
