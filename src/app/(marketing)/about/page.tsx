import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, XCircle } from "lucide-react";
import { CmsBlockRenderer } from "@/components/cms/cms-blocks";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { FRAMEWORK_STEPS, TRANSPARENCY_COMMITMENTS } from "@/config/marketing-content";
import { SITE } from "@/config/site";
import { FEATURE_IMAGES } from "@/config/visual-assets";
import { getPublishedCmsPage, isCmsEnabled } from "@/modules/cms/service";

const STATIC_DESCRIPTION =
  "Why Nazbeen Academy exists: structured, practical, risk-first Forex education with a commitment to transparency. No signal selling, no profit promises.";

async function activeAboutPage() {
  if (!(await isCmsEnabled())) return null;
  return getPublishedCmsPage("about");
}

export async function generateMetadata(): Promise<Metadata> {
  const page = await activeAboutPage();
  if (!page) {
    return { title: "About the academy", description: STATIC_DESCRIPTION, alternates: { canonical: "/about" } };
  }
  return {
    title: page.seo.title ?? page.title,
    description: page.seo.description ?? STATIC_DESCRIPTION,
    alternates: { canonical: "/about" },
    ...(page.seo.ogImageAssetId ? { openGraph: { images: [`/api/media/${page.seo.ogImageAssetId}`] } } : {}),
    ...(page.seo.noIndex ? { robots: { index: false, follow: false } } : {}),
  };
}

const principles = [
  {
    title: "Structure over improvisation",
    description:
      "Courses follow a deliberate order with checkpoints, because random videos produce random understanding.",
  },
  {
    title: "Practice before real money",
    description:
      "Analysis and execution are trained on historical data and simulators, where mistakes cost nothing and teach everything.",
  },
  {
    title: "Process over prediction",
    description:
      "Nobody consistently calls the market. A written, reviewable process is the only defensible edge an education can give you.",
  },
] as const;

export default async function AboutPage() {
  const page = await activeAboutPage();
  if (page) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <PageHeader crumbs={[{ label: "Home", href: "/" }, { label: "About" }]} title={page.title} />
        <div className="mt-10">
          <CmsBlockRenderer blocks={page.blocks} />
        </div>
        <div className="mt-10 flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/register">
              Create a free account
              <ArrowRight data-icon="inline-end" className="size-4" aria-hidden="true" />
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/academy">See the course catalog</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      <PageHeader
        crumbs={[{ label: "Home", href: "/" }, { label: "About" }]}
        title="About the Academy"
        description={SITE.tagline}
      />

      <div className="mt-10 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="space-y-3 p-6">
            <h2 className="text-base font-semibold text-foreground">Our story</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Most Forex education online is either an advertisement or an ego project. Beginners
              are sold dreams by people whose track records cannot be verified, and the few who
              study seriously end up stitching knowledge together from scattered videos, forums and
              expensive mistakes.
            </p>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Nazbeen Academy is a response to that: a structured curriculum, a practice environment
              on historical data, and review tools that measure your process. The goal is not to
              tell you what the market will do — nobody can — but to make you harder to hurt and
              easier to improve.
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              This page is editable content, not a fixed origin story: as the platform grows, the
              story grows with it — without invented milestones.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-3 p-6">
            <h2 className="text-base font-semibold text-foreground">Our mission</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Make Forex education more structured, practical, accessible and focused on long-term
              skill development — so that a student who finishes our paths understands the market,
              manages risk by default, and can improve on their own evidence.
            </p>
            <h2 className="pt-2 text-base font-semibold text-foreground">Our philosophy</h2>
            <ul className="space-y-2.5">
              {principles.map((principle) => (
                <li key={principle.title} className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">{principle.title}:</span>{" "}
                  {principle.description}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <section className="pt-12">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">
          Why risk management matters
        </h2>
        <div className="mt-5 space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            Trading foreign exchange involves substantial risk, and leverage amplifies losses as
            readily as gains. Most retail traders lose money — not because entries are hard, but
            because sizing, drawdowns and emotions are unmanaged. That is why the curriculum starts
            with risk, not with setups.
          </p>
          <p>
            Every course, drill and tool at the academy treats protection of capital as the
            prerequisite for everything else. If you take one idea from this page: risk you cannot
            define is risk you cannot survive.
          </p>
        </div>
      </section>

      <section className="pt-12">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">How we teach</h2>
        <ol className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {FRAMEWORK_STEPS.map((step) => (
            <li key={step.id} className="rounded-xl border border-border bg-card p-5">
              <h3 className="text-sm font-semibold text-foreground">{step.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                {step.description}
              </p>
            </li>
          ))}
        </ol>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <figure className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="relative aspect-[4/3]">
              <Image
                src={FEATURE_IMAGES.learningRoadmap}
                alt="Abstract illustration of a structured learning path"
                fill
                sizes="(max-width: 768px) 90vw, 45vw"
                className="object-cover"
              />
            </div>
            <figcaption className="px-4 py-3 text-xs leading-relaxed text-muted-foreground">
              Illustrative artwork for the dashboard learning roadmap — not a student progress
              screenshot.
            </figcaption>
          </figure>
          <figure className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="relative aspect-[4/3]">
              <Image
                src={FEATURE_IMAGES.liveLearning}
                alt="Abstract illustration of scheduled learning sessions"
                fill
                sizes="(max-width: 768px) 90vw, 45vw"
                className="object-cover"
              />
            </div>
            <figcaption className="px-4 py-3 text-xs leading-relaxed text-muted-foreground">
              Illustrative artwork for live learning — not a recording, attendance record or
              guarantee of upcoming sessions.
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="pt-12">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">
          Our commitment to transparency
        </h2>
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <Card>
            <CardContent className="space-y-2.5 p-6">
              <h3 className="text-sm font-semibold text-foreground">What we will never do</h3>
              <ul className="space-y-2">
                {TRANSPARENCY_COMMITMENTS.map((item) => (
                  <li
                    key={item.commitment}
                    className="flex items-start gap-2 text-sm text-muted-foreground"
                  >
                    <XCircle
                      className="mt-0.5 size-4 shrink-0 text-destructive"
                      aria-hidden="true"
                    />
                    {item.commitment}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="space-y-2.5 p-6">
              <h3 className="text-sm font-semibold text-foreground">How we keep that promise</h3>
              <ul className="space-y-2 text-sm leading-relaxed text-muted-foreground">
                <li>Features are labeled with their real availability state, everywhere.</li>
                <li>Sample data is wrapped in a visible “Sample preview” label.</li>
                <li>Prices are announced before anything is chargeable — no hidden fees.</li>
                <li>Legal copy is reviewed before public launch; pages state this openly.</li>
              </ul>
              <p className="text-xs leading-relaxed text-muted-foreground">{SITE.riskDisclaimer}</p>
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="pt-12">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">
          Where the platform is today
        </h2>
        <div className="mt-5 space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            The core learning loop is live: accounts and sessions, the student dashboard and admin
            area, database-backed courses and lessons, Market Lab and Market Replay on real
            historical candles, the trading journal with analytics, the AI tutor and moderated
            community spaces. Live sessions, certificates and mentorship run on the same records.
          </p>
          <p>
            What remains is depth, not scaffolding: more published curricula, more live sessions and
            more mentorship capacity. We add those openly instead of announcing them in advance —
            every page states only what is available today.
          </p>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/register">
              Create a free account
              <ArrowRight data-icon="inline-end" className="size-4" aria-hidden="true" />
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/academy">See the course catalog</Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
