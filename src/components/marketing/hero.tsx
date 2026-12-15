import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AvailabilityBadge } from "@/components/shared/availability-badge";
import { BRAND_IMAGES, HERO_IMAGES } from "@/config/visual-assets";

/**
 * Static, clearly-labeled illustration — not live market data, not simulated
 * profits. Represents the Market Lab replay experience, which is live in the
 * dashboard on real historical candles.
 */
function HeroChartPanel() {
  return (
    <figure className="relative mx-auto w-full max-w-md lg:max-w-none">
      <div className="rounded-2xl border border-border bg-card p-4 shadow-xl shadow-black/10">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-md bg-primary/15">
              <Compass className="size-3.5 text-primary" aria-hidden="true" />
            </span>
            <figcaption className="text-xs font-medium text-foreground">
              Market Lab — replay drill
            </figcaption>
          </div>
          <AvailabilityBadge status="live" />
        </div>
        <div className="relative mt-3 aspect-[4/5] overflow-hidden rounded-lg border border-border bg-background sm:aspect-[16/10]">
          <Image
            src={HERO_IMAGES.desktop}
            alt="Abstract market research illustration with disciplined candlestick geometry"
            fill
            sizes="(max-width: 1023px) 90vw, 40vw"
            className="hidden object-cover sm:block"
          />
          <Image
            src={HERO_IMAGES.mobile}
            alt="Abstract vertical market research illustration for smaller screens"
            fill
            sizes="90vw"
            className="object-cover sm:hidden"
          />
        </div>
        <p className="mt-3 border-t border-border pt-3 text-[11px] leading-relaxed text-muted-foreground">
          Static design illustration. Market Lab and Market Replay use real historical EUR/USD
          candles behind the login; this panel shows no live market data and implies no outcome.
        </p>
      </div>
    </figure>
  );
}

export function HeroSection() {
  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_70%_20%,--alpha(var(--color-primary)/12%),transparent_70%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-cover opacity-[0.08]"
        style={{ backgroundImage: `url(${BRAND_IMAGES.pattern})` }}
      />
      <div className="relative mx-auto grid w-full max-w-6xl gap-10 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:py-24">
        <div className="space-y-6">
          <p className="inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[11px] font-semibold tracking-[0.16em] text-primary uppercase">
            Trading education built for discipline
          </p>
          <h1 className="text-4xl leading-[1.05] font-semibold tracking-tight text-foreground sm:text-5xl lg:text-6xl">
            Learn the market.
            <br />
            <span className="text-primary">Master your process.</span>
          </h1>
          <p className="max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            Build real trading skills through structured education, market analysis, practice, risk
            management and intelligent performance tracking.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="lg" asChild>
              <Link href="/register">
                Start learning
                <ArrowRight data-icon="inline-end" className="size-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link href="/academy">Explore the academy</Link>
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Free account · No payment required · Education only, never financial advice
          </p>
        </div>
        <HeroChartPanel />
      </div>
    </section>
  );
}
