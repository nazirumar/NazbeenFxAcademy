import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, CalendarDays, Clock } from "lucide-react";
import { ResourceCard } from "@/components/marketing/resource-card";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RESOURCES, getResourceBySlug, getRelatedResources } from "@/config/resources-data";
import { SITE } from "@/config/site";
import { RESOURCE_IMAGES } from "@/config/visual-assets";

type Params = { slug: string };

export function generateStaticParams(): Params[] {
  return RESOURCES.map((article) => ({ slug: article.slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const article = getResourceBySlug(slug);
  if (!article) return {};
  const image = RESOURCE_IMAGES[article.slug];
  return {
    title: article.title,
    description: article.description,
    alternates: { canonical: `/resources/${article.slug}` },
    openGraph: {
      title: `${article.title} — ${SITE.name}`,
      description: article.description,
      type: "article",
      images: image
        ? [{ url: image, alt: `Abstract educational illustration for ${article.title}` }]
        : undefined,
    },
    twitter: image ? { card: "summary_large_image", images: [image] } : undefined,
  };
}

export default async function ResourceArticlePage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const article = getResourceBySlug(slug);
  if (!article) notFound();

  const related = getRelatedResources(article);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <PageHeader
        crumbs={[
          { label: "Home", href: "/" },
          { label: "Resources", href: "/resources" },
          { label: article.title },
        ]}
        title={article.title}
        description={article.description}
      />

      <div className="mt-6 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <Badge variant="secondary">{article.category}</Badge>
        <span className="flex items-center gap-1.5">
          <Clock className="size-3.5" aria-hidden="true" />
          {article.readingMinutes} min read
        </span>
        <span className="flex items-center gap-1.5">
          <CalendarDays className="size-3.5" aria-hidden="true" />
          Written {article.updatedAt}
        </span>
      </div>

      {RESOURCE_IMAGES[article.slug] ? (
        <div className="relative mt-6 aspect-[16/9] overflow-hidden rounded-xl border border-border">
          <Image
            src={RESOURCE_IMAGES[article.slug] as string}
            alt="Abstract educational illustration — not market data or a performance claim"
            fill
            sizes="(max-width: 768px) 90vw, 48rem"
            className="object-cover"
          />
        </div>
      ) : null}

      <article className="mt-8 space-y-5">
        {article.blocks.map((block, index) => {
          switch (block.type) {
            case "heading":
              return (
                <h2
                  key={index}
                  className="pt-3 text-lg font-semibold tracking-tight text-foreground"
                >
                  {block.text}
                </h2>
              );
            case "paragraph":
              return (
                <p
                  key={index}
                  className="text-sm leading-relaxed text-muted-foreground sm:text-base sm:leading-relaxed"
                >
                  {block.text}
                </p>
              );
            case "list":
              return block.ordered ? (
                <ol
                  key={index}
                  className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground"
                >
                  {block.items.map((item) => (
                    <li key={item} className="leading-relaxed">
                      {item}
                    </li>
                  ))}
                </ol>
              ) : (
                <ul key={index} className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
                  {block.items.map((item) => (
                    <li key={item} className="leading-relaxed">
                      {item}
                    </li>
                  ))}
                </ul>
              );
            case "callout":
              return (
                <p
                  key={index}
                  className="rounded-xl border border-primary/30 bg-primary/[0.06] px-4 py-3 text-sm leading-relaxed text-muted-foreground"
                >
                  {block.text}
                </p>
              );
          }
        })}
      </article>

      <p className="mt-10 rounded-xl border border-border bg-card/60 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
        This article is education, not financial advice. Trading foreign exchange carries a high
        risk of loss — see the{" "}
        <Link
          href="/risk-disclosure"
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          risk disclosure
        </Link>
        .
      </p>

      <div className="mt-8 flex flex-wrap gap-3">
        <Button variant="outline" asChild>
          <Link href="/resources">
            <ArrowRight data-icon="inline-start" className="size-4 rotate-180" aria-hidden="true" />
            Back to resources
          </Link>
        </Button>
        <Button asChild>
          <Link href="/register">Create a free account</Link>
        </Button>
      </div>

      {related.length > 0 ? (
        <section className="pt-14">
          <h2 className="text-lg font-semibold tracking-tight text-foreground">Related articles</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {related.map((relatedArticle) => (
              <ResourceCard key={relatedArticle.slug} article={relatedArticle} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
