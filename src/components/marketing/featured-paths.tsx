import { SectionHeading } from "@/components/marketing/section-heading";
import { LearningPathCard } from "@/components/marketing/learning-path-card";
import { LEARNING_PATHS } from "@/config/academy-data";

export function FeaturedPathsSection() {
  return (
    <section id="learning-paths" className="scroll-mt-20 border-t border-border bg-card/40">
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionHeading
            align="start"
            eyebrow="Featured learning paths"
            title="Six structured routes through the curriculum"
            description="Sample paths built from the committed course catalog. Paths become enrollable as the course engine ships."
          />
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {LEARNING_PATHS.map((path) => (
            <LearningPathCard key={path.slug} path={path} />
          ))}
        </div>
        <p className="mt-8 text-xs leading-relaxed text-muted-foreground">
          The paths above are the planned curriculum, published in advance for transparency. Course
          counts are computed from the committed catalog — they are marked “in development” until
          their lessons actually ship.
        </p>
      </div>
    </section>
  );
}
