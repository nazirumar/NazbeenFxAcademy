import { Check } from "lucide-react";
import { SectionHeading } from "@/components/marketing/section-heading";
import { DemoPreview } from "@/components/shared/demo-preview";

/**
 * Interface preview: styled skeletons + honest labels wrapped in the
 * DemoPreview shell — no fake user data, no invented performance numbers.
 */
const previewRows = [
  { label: "My Learning", value: "No enrolled courses yet" },
  { label: "Practice streak", value: "Starts with your first drill" },
  { label: "Journal entries", value: "Nothing logged so far" },
];

export function PlatformPreviewSection() {
  return (
    <section className="border-t border-border">
      <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[1fr_1fr]">
        <div>
          <SectionHeading
            align="start"
            eyebrow="Platform preview"
            title="One calm dashboard for the whole loop"
            description="Your learning, practice tools and review data live behind a single, uncluttered dashboard. This is the layout you sign into — the preview shows honest empty states instead of invented student data."
          />
          <ul className="mt-6 space-y-2.5">
            {[
              "Structured courses with progress checkpoints",
              "A strategy lab for written, testable trade rules",
              "A journal that reviews your process, not just your results",
              "Risk and exposure checks built into every tool",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-sm text-muted-foreground">
                <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <DemoPreview
          label="Dashboard — Overview"
          caption="Sample composition with honest placeholder widgets — no invented student data."
        >
          <div className="space-y-3">
            <div className="h-6 w-40 rounded-md bg-muted" aria-hidden="true" />
            {previewRows.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/60 px-3 py-3"
              >
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-foreground">{row.label}</p>
                  <div className="h-2 w-24 rounded bg-muted" aria-hidden="true" />
                </div>
                <p className="text-[11px] text-muted-foreground">{row.value}</p>
              </div>
            ))}
          </div>
        </DemoPreview>
      </div>
    </section>
  );
}
