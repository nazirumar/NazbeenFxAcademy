import { SectionHeading } from "@/components/marketing/section-heading";
import { LearningPathCard } from "@/components/marketing/learning-path-card";
import type { LearningPath } from "@/config/academy-data";
import { getLearningPaths } from "@/modules/courses/queries";

/** Highest course difficulty in the path, shown as the path's level. */
function pathDifficulty(
  courses: { course: { difficulty: string } }[],
): LearningPath["difficulty"] {
  const rank: Record<string, number> = { BEGINNER: 0, INTERMEDIATE: 1, ADVANCED: 2 };
  const highest = courses.reduce(
    (max, entry) => Math.max(max, rank[entry.course.difficulty] ?? 0),
    0,
  );
  return highest >= 2 ? "Advanced" : highest === 1 ? "Intermediate" : "Beginner";
}

/** DB-backed paths: the cards mirror the real catalog. */
export async function FeaturedPathsSection() {
  const paths = await getLearningPaths();
  const cards: LearningPath[] = paths.map((path) => ({
    slug: path.slug,
    title: path.title,
    description: path.description,
    difficulty: pathDifficulty(path.courses),
    courseCount: path.courses.length,
  }));

  return (
    <section id="learning-paths" className="scroll-mt-20 border-t border-border bg-card/40">
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionHeading
            align="start"
            eyebrow="Featured learning paths"
            title="Structured routes through the curriculum"
            description="Real learning paths from the academy catalog. Each one is built from published lessons and is enrollable from your dashboard once you have an account."
          />
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((path) => (
            <LearningPathCard key={path.slug} path={path} />
          ))}
        </div>
        <p className="mt-8 text-xs leading-relaxed text-muted-foreground">
          Every path and course count above comes from the live catalog — nothing is a placeholder.
        </p>
      </div>
    </section>
  );
}
