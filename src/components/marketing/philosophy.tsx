import { BookOpenCheck, Scale, Target } from "lucide-react";
import { SectionHeading } from "@/components/marketing/section-heading";
import { Card, CardContent } from "@/components/ui/card";

const principles = [
  {
    icon: Target,
    title: "Understanding the market",
    description:
      "Mechanics first: how Forex actually works, what moves prices and why — so every concept you learn later has something solid underneath it.",
  },
  {
    icon: BookOpenCheck,
    title: "Building a process",
    description:
      "Trading skill is a written, repeatable routine — analysis, decisions, records. We optimize for rules you can follow, not opinions you can't.",
  },
  {
    icon: Scale,
    title: "Practicing without financial risk",
    description:
      "Historical replay and simulators let you make your expensive mistakes on data instead of on a live account. Practice is where errors belong.",
  },
  {
    icon: Scale,
    title: "Managing risk",
    description:
      "Position sizing, loss limits and drawdown awareness are taught before entries and indicators — they are what decide survival.",
  },
  {
    icon: Target,
    title: "Reviewing decisions",
    description:
      "A structured journal records what you actually did, so improvement is based on your own evidence instead of selective memory.",
  },
  {
    icon: BookOpenCheck,
    title: "Improving consistency",
    description:
      "Change one variable at a time, measure honestly, repeat. Consistency — not lucky wins — is the observable outcome of a good process.",
  },
] as const;

export function PhilosophySection() {
  return (
    <section className="border-t border-border bg-card/40">
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <SectionHeading
          eyebrow="Learning philosophy"
          title="Skills are built, not bought"
          description="Nazbeen Academy exists to teach the craft of trading as a disciplined, reviewable process — the opposite of signal groups and get-rich marketing."
        />
        <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {principles.map(({ icon: Icon, title, description }) => (
            <Card key={title} className="bg-background/60">
              <CardContent className="space-y-3 p-6">
                <span className="flex size-10 items-center justify-center rounded-lg bg-primary/12 text-primary">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <h3 className="text-base font-semibold text-foreground">{title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}
