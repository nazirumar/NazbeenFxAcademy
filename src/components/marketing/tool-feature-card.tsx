import Image from "next/image";
import Link from "next/link";
import type { ComponentType } from "react";
import { ArrowRight, Check, CircleDashed, Eye } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { ToolAvailability, ToolFeature } from "@/config/tools-data";
import { TOOL_IMAGES } from "@/config/visual-assets";
import { cn } from "@/lib/utils";

const stateConfig: Record<
  ToolAvailability,
  { label: string; className: string; icon: ComponentType<{ className?: string }> }
> = {
  available: {
    label: "Available",
    className: "bg-success/15 text-success ring-1 ring-success/30",
    icon: Check,
  },
  preview: {
    label: "Preview",
    className: "bg-primary/12 text-primary ring-1 ring-primary/30",
    icon: Eye,
  },
  "coming-soon": {
    label: "Coming soon",
    className: "text-muted-foreground",
    icon: CircleDashed,
  },
};

export function ToolFeatureCard({
  tool,
  icon: Icon,
}: {
  tool: ToolFeature;
  icon: ComponentType<{ className?: string }>;
}) {
  const state = stateConfig[tool.availability];
  const image = TOOL_IMAGES[tool.slug];

  return (
    <Card className="bg-card">
      <CardContent className="flex h-full flex-col gap-4 p-6">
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
        <div className="flex items-start justify-between gap-3">
          <span className="flex size-10 items-center justify-center rounded-lg bg-primary/12 text-primary">
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <Badge variant="secondary" className={cn("tracking-wide uppercase", state.className)}>
            <state.icon className="size-3" aria-hidden="true" />
            {state.label}
          </Badge>
        </div>
        <div>
          <h2 className="text-base font-semibold text-foreground">{tool.name}</h2>
          <p className="mt-0.5 text-sm font-medium text-primary">{tool.tagline}</p>
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">{tool.description}</p>
        <ul className="space-y-1.5">
          {tool.benefits.map((benefit) => (
            <li key={benefit} className="flex items-start gap-2 text-sm text-muted-foreground">
              <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              {benefit}
            </li>
          ))}
        </ul>
        <div className="mt-auto space-y-3 border-t border-border pt-4">
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Access:</span> {tool.accessRequirement}
          </p>
          {tool.availability === "available" && tool.href ? (
            <Button className="w-full" asChild>
              <Link href={tool.href}>
                Open tool
                <ArrowRight data-icon="inline-end" className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          ) : tool.availability === "available" ? (
            <Button className="w-full" asChild>
              <Link href="/register">
                Open tool
                <ArrowRight data-icon="inline-end" className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          ) : tool.availability === "preview" ? (
            <Button variant="outline" className="w-full" asChild>
              <Link href="/register">
                Preview with a free account
                <ArrowRight data-icon="inline-end" className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          ) : (
            <Button variant="outline" className="w-full" disabled>
              {state.label} — not available yet
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
