import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  Bot,
  Calculator,
  CandlestickChart,
  FolderKanban,
  Globe,
  ListChecks,
  NotebookPen,
  Percent,
  Pipette,
  Rewind,
  Scale,
  ShieldHalf,
  Target,
  Landmark,
} from "lucide-react";
import { ToolFeatureCard } from "@/components/marketing/tool-feature-card";
import { PageHeader } from "@/components/shared/page-header";
import { TOOL_FEATURES } from "@/config/tools-data";

export const metadata: Metadata = {
  title: "Trading tools",
  description:
    "Nazbeen Academy's practice technology: Market Lab historical replay, Market Replay sessions, the trading journal, risk calculator, Strategy Lab and the AI trading tutor - with honest availability states.",
  alternates: { canonical: "/tools" },
};

const LIVE_TOOLS = [
  {
    name: "Position size calculator",
    href: "/tools/position-size",
    icon: Scale,
    description: "Fit your position to your risk budget - with configurable instrument specs and rates you supply.",
  },
  {
    name: "Pip & lot calculator",
    href: "/tools/pip-calculator",
    icon: Pipette,
    description: "Pip, point and tick values for standard pairs, JPY quotes and configurable metals.",
  },
  {
    name: "Risk / reward calculator",
    href: "/tools/risk-reward",
    icon: ListChecks,
    description: "Ratio and break-even win rate for a planned trade - labeled as estimates before costs.",
  },
  {
    name: "Currency converter",
    href: "/tools/currency-converter",
    icon: ArrowLeftRight,
    description: "Convert amounts using an exchange rate you provide. No live rates are fetched or invented.",
  },
  {
    name: "Gain & loss percentage",
    href: "/tools/gain-loss",
    icon: Percent,
    description: "Calculate percentage change between starting and ending values. Plain arithmetic, no performance claims.",
  },
  {
    name: "Pivot point calculator",
    href: "/tools/pivot-points",
    icon: Target,
    description: "Classic floor pivot, support and resistance levels from prior high/low/close values you supply.",
  },
  {
    name: "Currency correlation calculator",
    href: "/tools/correlation",
    icon: BarChart3,
    description: "Pearson correlation from two number series you enter. No market data fetched; not a trading signal.",
  },
  {
    name: "Risk-on / risk-off meter",
    href: "/tools/risk-sentiment",
    icon: Calculator,
    description: "Educational checklist that scores your selected indicator states. No live sentiment feed or signals.",
  },
  {
    name: "Forex session clock",
    href: "/tools/forex-sessions",
    icon: Globe,
    description: "Sydney, Tokyo, London, New York - daylight-saving aware, with overlaps in your timezone.",
  },
  {
    name: "Economic calendar",
    href: "/tools/economic-calendar",
    icon: CandlestickChart,
    description: "Documented provider data, cached per its terms - or an honest unavailable state, never invented events.",
  },
  {
    name: "Forex regulatory organizations",
    href: "/tools/forex-regulators",
    icon: Landmark,
    description: "Reference list of major regulators and what to verify before using a broker. Educational only.",
  },
] as const;

const toolIcons = {
  "market-lab": CandlestickChart,
  "market-replay": Rewind,
  "trading-journal": NotebookPen,
  "risk-calculator": ShieldHalf,
  "strategy-lab": FolderKanban,
  "ai-trading-tutor": Bot,
} as const;

export default function ToolsPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      <PageHeader
        crumbs={[{ label: "Home", href: "/" }, { label: "Trading Tools" }]}
        title="Practice technology, honestly labeled."
        description="Each tool turns a piece of the education loop - analysis, execution, review - into something you can train deliberately. Availability reflects what actually exists today: Market Lab and Market Replay run on real historical EUR/USD candles, the trading journal, strategy lab, AI tutor and calculators are live, and every card says which is which."
      />

      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {TOOL_FEATURES.map((tool) => (
          <ToolFeatureCard
            key={tool.slug}
            tool={tool}
            icon={toolIcons[tool.slug as keyof typeof toolIcons]}
          />
        ))}
      </div>

      <section className="pt-14" aria-labelledby="live-tools-heading">
        <h2 id="live-tools-heading" className="text-lg font-semibold tracking-tight text-foreground">
          Available now - calculators &amp; reference tools
        </h2>
        <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
          Tools you can use today. Calculators use transparent formulas and the inputs you provide.
          Where live market data is not integrated, the tool says so and never invents rates, prices, or sentiment.
        </p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {LIVE_TOOLS.map((tool) => (
            <Link key={tool.href} href={tool.href} className="group rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/50">
              <span className="flex size-10 items-center justify-center rounded-lg bg-primary/12 text-primary">
                <tool.icon className="size-5" aria-hidden="true" />
              </span>
              <h3 className="mt-3 text-base font-semibold text-foreground">{tool.name}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{tool.description}</p>
              <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary">
                Open tool <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="pt-14">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">
          Demo previews, clearly marked
        </h2>
        <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
          Interface compositions on this site (like the dashboard preview on the homepage) are
          sample data wrapped in a visible &ldquo;Sample preview&rdquo; label. No fictional student performance
          is ever presented as real.
        </p>
      </section>
    </div>
  );
}
