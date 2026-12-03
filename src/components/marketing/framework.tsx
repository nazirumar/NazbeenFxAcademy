import { SectionHeading } from "@/components/marketing/section-heading";
import { FRAMEWORK_STEPS } from "@/config/marketing-content";

/**
 * The five-step learning framework rendered as a connected process diagram
 * (numbered cards with a connecting line on desktop).
 */
export function FrameworkSection() {
  return (
    <section className="border-t border-border">
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <SectionHeading
          eyebrow="The framework"
          title="Learn · Analyze · Practice · Review · Improve"
          description="A closed loop. Each stage feeds the next, so improvement comes from your own reviewed evidence instead of luck."
        />
        <ol className="relative mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div
            aria-hidden="true"
            className="absolute top-6 right-[10%] left-[10%] hidden h-px border-t border-dashed border-primary/30 lg:block"
          />
          {FRAMEWORK_STEPS.map((step, index) => (
            <li key={step.id} className="relative">
              <div className="flex h-full flex-col gap-3 rounded-xl border border-border bg-card p-5">
                <span className="flex size-9 items-center justify-center rounded-full border border-primary/40 bg-primary/10 font-mono text-xs font-medium text-primary">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h3 className="text-base font-semibold text-foreground">{step.title}</h3>
                <p className="text-sm font-medium text-foreground/90">{step.headline}</p>
                <p className="text-sm leading-relaxed text-muted-foreground">{step.description}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
