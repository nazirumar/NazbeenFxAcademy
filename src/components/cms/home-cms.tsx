import { CTASection } from "@/components/marketing/cta-section";
import { getPublicMediaAssets } from "@/modules/cms/service";
import { getLearningPaths } from "@/modules/courses/queries";
import { getPublicPlans } from "@/modules/billing/queries";
import { formatMinor } from "@/modules/billing/money";
import { RESOURCES } from "@/config/resources-data";
import { RISK_PRINCIPLES } from "@/config/marketing-content";
import { LearningPathCard } from "@/components/marketing/learning-path-card";
import { ResourceCard } from "@/components/marketing/resource-card";
import { PricingCard, type MarketingPlanCard } from "@/components/marketing/pricing-card";
import { SectionHeading } from "@/components/marketing/section-heading";
import { Button } from "@/components/ui/button";

import { Card, CardContent } from "@/components/ui/card";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, BookOpen, Bot, Calendar, ChartCandlestick, CheckCircle, Compass, GraduationCap, NotebookPen, Route, Shield, Target, Users } from "lucide-react";
import type { CmsBlock } from "@/modules/cms/schemas";
import type { LearningPath } from "@/config/academy-data";

const ICONS = {
  compass: Compass,
  shield: Shield,
  "book-open": BookOpen,
  "chart-candlestick": ChartCandlestick,
  "notebook-pen": NotebookPen,
  bot: Bot,
  target: Target,
  users: Users,
  calendar: Calendar,
  route: Route,
  "check-circle": CheckCircle,
  "graduation-cap": GraduationCap,
} as const;

function Icon({ name, className }: { name?: string; className?: string }) {
  const Cmp = (name && ICONS[name as keyof typeof ICONS]) || CheckCircle;
  return <Cmp className={className} aria-hidden="true" />;
}

function pathDifficulty(courses: { course: { difficulty: string } }[]): LearningPath["difficulty"] {
  const rank: Record<string, number> = { BEGINNER: 0, INTERMEDIATE: 1, ADVANCED: 2 };
  const highest = courses.reduce((max, entry) => Math.max(max, rank[entry.course.difficulty] ?? 0), 0);
  return highest >= 2 ? "Advanced" : highest === 1 ? "Intermediate" : "Beginner";
}

function collectImageIds(blocks: CmsBlock[]): string[] {
  const ids: string[] = [];
  for (const block of blocks) {
    const b = block as Record<string, unknown>;
    if (typeof b.imageAssetId === "string") ids.push(b.imageAssetId);
    if (typeof b.mobileImageAssetId === "string") ids.push(b.mobileImageAssetId);
    if (Array.isArray(b.items)) for (const item of b.items as Array<Record<string, unknown>>) if (typeof item.imageAssetId === "string") ids.push(item.imageAssetId);
  }
  return ids;
}

function InternalCta({ href, label, variant = "primary" }: { href: string; label: string; variant?: "primary" | "secondary" }) {
  const cls = variant === "primary"
    ? "inline-flex items-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
    : "inline-flex items-center rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted";
  return <Link href={href} className={cls}>{label}</Link>;
}

/** Render published CMS blocks using real marketing components/records where possible. */
/**
 * Home renderer: maps validated CMS blocks to the real marketing components/records.
 * Unknown/hidden blocks are ignored. No fake records are created; selections resolve
 * against real DB/static catalog data and fall back to safe empty states.
 */
export async function HomeCmsRenderer({ blocks }: { blocks: CmsBlock[] }) {
  const visible = blocks.filter((b) => (b as { visible?: boolean }).visible !== false);
  const media = await getPublicMediaAssets(collectImageIds(visible));
  const paths = await getLearningPaths().catch(() => []);
  const plans = await getPublicPlans().catch(() => []);

  const nodes = await Promise.all(visible.map(async (block, index) => {
    const key = `${block.type}-${(block as { id?: string }).id ?? index}`;
    switch (block.type) {
      case "HERO": {
        const image = block.imageAssetId ? media.get(block.imageAssetId) : undefined;
        return (
          <section key={key} className="border-b border-border bg-background">
            <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:items-center lg:py-24">
              <div className="space-y-6">
                {block.eyebrow ? <p className="text-xs font-semibold tracking-wide text-primary uppercase">{block.eyebrow}</p> : null}
                <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-5xl">{block.heading}</h1>
                <p className="max-w-xl text-base leading-relaxed text-muted-foreground">{block.description}</p>
                <div className="flex flex-wrap gap-3">
                  {block.primaryCtaLabel && block.primaryCtaHref ? <InternalCta href={block.primaryCtaHref} label={block.primaryCtaLabel} /> : null}
                  {block.secondaryCtaLabel && block.secondaryCtaHref ? <InternalCta href={block.secondaryCtaHref} label={block.secondaryCtaLabel} variant="secondary" /> : null}
                </div>
              </div>
              <div className="overflow-hidden rounded-2xl border border-border bg-card/60 p-4">
                {image ? (
                  <Image src={`/api/media/${image.id}`} alt={image.altText} width={image.width ?? 1200} height={image.height ?? 800} unoptimized className="h-auto w-full rounded-xl object-cover" />
                ) : (
                  <div className="flex aspect-[4/3] items-center justify-center rounded-xl bg-gradient-to-br from-primary/10 via-background to-background p-8 text-center">
                    <div>
                      <p className="text-sm font-medium text-foreground">{block.heading}</p>
                      <p className="mt-2 text-xs text-muted-foreground">Add a hero image in the CMS editor to show it here.</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>
        );
      }
      case "PHILOSOPHY":
        return (
          <section key={key} className="border-t border-border bg-background">
            <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
              <SectionHeading eyebrow={block.eyebrow} title={block.heading} description={block.description} align="start" />
              <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {block.items.map((item, i) => {
                  const image = item.imageAssetId ? media.get(item.imageAssetId) : undefined;
                  return (
                    <Card key={`${item.title}-${i}`} className="bg-card/60">
                      <CardContent className="p-5">
                        {image ? <Image src={`/api/media/${image.id}`} alt={image.altText} width={image.width ?? 800} height={image.height ?? 500} unoptimized className="mb-4 h-auto w-full rounded-lg object-cover" /> : <span className="mb-4 inline-flex size-9 items-center justify-center rounded-lg bg-primary/12 text-primary"><Icon name={item.icon} className="size-4.5" /></span>}
                        <h3 className="text-base font-semibold text-foreground">{item.title}</h3>
                        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.description}</p>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>
          </section>
        );
      case "LEARNING_FRAMEWORK":
        return (
          <section key={key} className="border-t border-border bg-card/40">
            <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
              <SectionHeading eyebrow={block.eyebrow} title={block.heading} description={block.description} align="start" />
              <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                {block.steps.map((step, i) => (
                  <div key={`${step.title}-${i}`} className="rounded-xl border border-border bg-surface p-4">
                    <p className="text-[11px] font-semibold text-primary">Step {i + 1}</p>
                    <h3 className="mt-1 text-sm font-semibold text-foreground">{step.title}</h3>
                    {step.headline ? <p className="mt-1 text-xs font-medium text-foreground/80">{step.headline}</p> : null}
                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{step.description}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        );
      case "FEATURED_PATHS": {
        const selected = (block.pathSlugs ?? []).map((slug) => paths.find((p) => p.slug === slug)).filter(Boolean) as typeof paths;
        const cards: LearningPath[] = (selected.length > 0 ? selected : paths.slice(0, 3)).map((path) => ({
          slug: path.slug,
          title: path.title,
          description: path.description,
          difficulty: pathDifficulty(path.courses),
          courseCount: path.courses.length,
        }));
        return (
          <section key={key} id="learning-paths" className="scroll-mt-20 border-t border-border bg-card/40">
            <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
              <SectionHeading align="start" eyebrow={block.eyebrow} title={block.heading} description={block.description} />
              {cards.length > 0 ? (
                <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {cards.map((path) => <LearningPathCard key={path.slug} path={path} />)}
                </div>
              ) : (
                <p className="mt-8 text-sm text-muted-foreground">Learning paths will appear here once published in the catalog.</p>
              )}
            </div>
          </section>
        );
      }
      case "PLATFORM_FEATURES":
        return (
          <section key={key} className="border-t border-border">
            <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
              <SectionHeading align="start" eyebrow={block.eyebrow} title={block.heading} description={block.description} />
              <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {block.items.map((item, i) => {
                  const image = item.imageAssetId ? media.get(item.imageAssetId) : undefined;
                  const content = (
                    <Card className="h-full bg-card transition-colors hover:border-primary/40">
                      <CardContent className="flex h-full flex-col gap-3 p-5">
                        {image ? <Image src={`/api/media/${image.id}`} alt={image.altText} width={image.width ?? 800} height={image.height ?? 450} unoptimized className="h-auto w-full rounded-lg object-cover" /> : <span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary/12 text-primary"><Icon name={item.icon} className="size-4.5" /></span>}
                        <h3 className="text-base font-semibold text-foreground">{item.title}</h3>
                        <p className="text-sm leading-relaxed text-muted-foreground">{item.description}</p>
                        {item.href ? <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-medium text-primary">Explore <ArrowRight className="size-3.5" aria-hidden="true" /></span> : null}
                      </CardContent>
                    </Card>
                  );
                  return item.href ? <Link key={`${item.title}-${i}`} href={item.href}>{content}</Link> : <div key={`${item.title}-${i}`}>{content}</div>;
                })}
              </div>
            </div>
          </section>
        );
      case "RISK_PRINCIPLES":
        return (
          <section key={key} className="border-t border-border bg-card/40">
            <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
              <SectionHeading eyebrow={block.eyebrow} title={block.heading} description={block.description} align="start" />
              <div className="mt-10 grid gap-4 sm:grid-cols-2">
                {(block.items.length ? block.items : RISK_PRINCIPLES).map((item, i) => (
                  <div key={`${item.title}-${i}`} className="rounded-xl border border-border bg-surface p-5">
                    <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.description}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        );
      case "FREE_LEARNING": {
        const selected = (block.resourceSlugs ?? []).map((slug) => RESOURCES.find((r) => r.slug === slug)).filter(Boolean);
        const featured = (selected.length > 0 ? selected : RESOURCES.slice(0, 3)) as typeof RESOURCES[number][];
        return (
          <section key={key} className="border-t border-border">
            <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <SectionHeading align="start" eyebrow={block.eyebrow} title={block.heading} description={block.description} />
                {block.ctaHref && block.ctaLabel ? <Button variant="ghost" asChild><Link href={block.ctaHref}>{block.ctaLabel}<ArrowRight data-icon="inline-end" className="size-4" aria-hidden="true" /></Link></Button> : null}
              </div>
              <div className="mt-10 grid gap-4 md:grid-cols-3">
                {featured.map((article) => <ResourceCard key={article.slug} article={article} />)}
              </div>
            </div>
          </section>
        );
      }
      case "MEMBERSHIP_PREVIEW": {
        const selected = (block.planSlugs ?? [])
          .map((slug) => plans.find((p) => p.slug === slug))
          .filter((p): p is (typeof plans)[number] => Boolean(p));
        const shown = selected.length > 0 ? selected : plans;
        const cards: MarketingPlanCard[] = shown.map((plan) => {
          const isFree = plan.slug === "free";
          const purchasable = plan.priceMinor > 0;
          return {
            id: plan.slug,
            name: plan.name,
            priceLabel: purchasable ? `${formatMinor(plan.priceMinor, plan.currency)}${plan.interval === "MONTHLY" ? "/mo" : plan.interval === "QUARTERLY" ? "/quarter" : plan.interval === "YEARLY" ? "/yr" : ""}` : isFree ? "Free" : "Price TBA",
            blurb: plan.description,
            features: plan.features.map((feature) => ({ text: feature.label, included: feature.implemented })),
            cta: isFree ? { label: "Create free account", href: "/register", enabled: true } : purchasable ? { label: "Subscribe with Paystack", href: `/checkout/${plan.slug}`, enabled: true } : { label: "Checkout opens with the announced price", href: "/pricing", enabled: false },
            highlight: plan.slug === "pro",
          };
        });
        return (
          <section key={key} className="scroll-mt-20 border-t border-border bg-card/40">
            <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
              <SectionHeading eyebrow={block.eyebrow} title={block.heading} description={block.description} />
              {cards.length > 0 ? <div className="mt-10 grid gap-4 lg:grid-cols-2">{cards.map((plan) => <PricingCard key={plan.id} plan={plan} />)}</div> : <p className="mt-8 text-sm text-muted-foreground">Membership plans will appear here when available.</p>}
            </div>
          </section>
        );
      }
      case "FINAL_CTA":
        return (
          <CTASection
            key={key}
            headline={block.heading}
            description={block.description}
            primaryLabel={block.primaryCtaLabel ?? "Get started"}
            primaryHref={block.primaryCtaHref ?? "/register"}
            secondaryLabel={block.secondaryCtaLabel}
            secondaryHref={block.secondaryCtaHref}
          />
        );
      case "RICH_TEXT":
      case "LINK_LIST":
      case "FAQ":
      case "FEATURE_GRID": {
        // Generic CMS blocks can appear on home; render with the shared safe renderer.
        const { CmsBlockRenderer } = await import("@/components/cms/cms-blocks");
        return <div key={key} className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6"><CmsBlockRenderer blocks={[block]} /></div>;
      }
      default:
        return null;
    }
  }));

  return <>{nodes}</>;
}
