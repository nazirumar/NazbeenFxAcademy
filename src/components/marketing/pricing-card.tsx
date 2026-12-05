import Link from "next/link";
import { Check, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface MarketingPlanCard {
  id: string;
  name: string;
  priceLabel: string;
  blurb: string;
  features: readonly { text: string; included: boolean }[];
  cta: { label: string; href: string; enabled: boolean };
  highlight?: boolean;
  footnote?: string;
}

export function PricingCard({ plan }: { plan: MarketingPlanCard }) {
  return (
    <Card
      className={cn(
        "flex h-full flex-col bg-card",
        plan.highlight && "border-primary/40 ring-1 ring-primary/25",
      )}
    >
      <CardContent className="flex h-full flex-col gap-4 p-6">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold text-foreground">{plan.name}</h2>
          <p className="text-sm font-medium text-muted-foreground">{plan.priceLabel}</p>
        </div>
        <p className="text-sm text-muted-foreground">{plan.blurb}</p>
        <ul className="space-y-2">
          {plan.features.map((feature) => (
            <li
              key={feature.text}
              className={cn(
                "flex items-start gap-2 text-sm",
                feature.included ? "text-muted-foreground" : "text-muted-foreground/50",
              )}
            >
              {feature.included ? (
                <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              ) : (
                <Minus className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className={feature.included ? "" : "line-through"}>{feature.text}</span>
            </li>
          ))}
        </ul>
        <div className="mt-auto space-y-2">
          {plan.cta.enabled ? (
            <Button className="w-full" asChild>
              <Link href={plan.cta.href}>{plan.cta.label}</Link>
            </Button>
          ) : (
            <Button variant="outline" className="w-full" disabled>
              <Minus data-icon="inline-start" className="size-4" aria-hidden="true" />
              {plan.cta.label}
            </Button>
          )}
          {plan.footnote ? <p className="text-xs text-muted-foreground">{plan.footnote}</p> : null}
        </div>
      </CardContent>
    </Card>
  );
}
