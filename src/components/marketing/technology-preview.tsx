import Image from "next/image";
import Link from "next/link";
import { Bot, CandlestickChart, FolderKanban, NotebookPen, Rewind, ShieldHalf } from "lucide-react";
import { SectionHeading } from "@/components/marketing/section-heading";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { TOOL_FEATURES } from "@/config/tools-data";
import { TOOL_IMAGES } from "@/config/visual-assets";
import type { ComponentType } from "react";

const toolIcons: Record<string, ComponentType<{ className?: string }>> = {
  "market-lab": CandlestickChart,
  "market-replay": Rewind,
  "trading-journal": NotebookPen,
  "risk-calculator": ShieldHalf,
  "strategy-lab": FolderKanban,
  "ai-trading-tutor": Bot,
};

const availabilityLabel = {
  available: "Available",
  preview: "Preview",
  "coming-soon": "Coming soon",
} as const;

export function TechnologyPreviewSection() {
  return (
    <section id="platform" className="scroll-mt-20 border-t border-border">
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionHeading
            align="start"
            eyebrow="Trading technology"
            title="A practice environment, not a prediction service"
            description="Each tool turns a piece of the education loop — analysis, execution, review — into something you can train deliberately."
          />
          <Link
            href="/tools"
            className="text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Explore all tools →
          </Link>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {TOOL_FEATURES.map((tool) => {
            const Icon = toolIcons[tool.slug] ?? CandlestickChart;
            const image = TOOL_IMAGES[tool.slug];
            return (
              <Card key={tool.slug} className="bg-card">
                <CardContent className="flex h-full flex-col gap-3 p-6">
                  {image ? (
                    <div className="relative aspect-[4/3] overflow-hidden rounded-lg border border-border">
                      <Image
                        src={image}
                        alt="Abstract product illustration — not a screenshot or performance claim"
                        fill
                        sizes="(max-width: 640px) 90vw, (max-width: 1024px) 45vw, 30vw"
                        className="object-cover"
                      />
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex size-9 items-center justify-center rounded-lg bg-primary/12 text-primary">
                      <Icon className="size-4.5" aria-hidden="true" />
                    </span>
                    <Badge
                      variant="outline"
                      className={
                        tool.availability === "available"
                          ? "bg-success/15 text-success ring-1 ring-success/30"
                          : "text-muted-foreground"
                      }
                    >
                      {availabilityLabel[tool.availability]}
                    </Badge>
                  </div>
                  <h3 className="text-base font-semibold text-foreground">
                    <Link
                      href={tool.availability === "available" && tool.href ? tool.href : "/tools"}
                      className="transition-colors hover:text-primary"
                    >
                      {tool.name}
                    </Link>
                  </h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {tool.tagline}. {tool.description.split(".")[0]}.
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
        <p className="mt-8 text-center text-sm text-muted-foreground">
          Every tool is labeled with its real availability state —{" "}
          <Link
            href="/tools"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            see every tool and what it includes
          </Link>
          .
        </p>
      </div>
    </section>
  );
}
