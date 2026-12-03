import { ShieldHalf } from "lucide-react";
import { SectionHeading } from "@/components/marketing/section-heading";
import { RISK_PRINCIPLES } from "@/config/marketing-content";
import { SITE } from "@/config/site";

export function RiskFirstSection() {
  return (
    <section className="border-t border-border bg-primary/[0.04]">
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="space-y-5">
          <span className="flex size-11 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <ShieldHalf className="size-5.5" aria-hidden="true" />
          </span>
          <SectionHeading
            align="start"
            eyebrow="Risk-first education"
            title="The first skill we teach is survival"
            description="Foreign exchange is a high-risk arena where most retail participants lose money. Nazbeen Academy treats that fact as the starting point of the curriculum, not as a footnote."
          />
        </div>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {RISK_PRINCIPLES.map((principle) => (
            <li key={principle.title} className="rounded-xl border border-border bg-card p-5">
              <h3 className="text-sm font-semibold text-foreground">{principle.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {principle.description}
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-xs leading-relaxed text-muted-foreground">{SITE.riskDisclaimer}</p>
      </div>
    </section>
  );
}
