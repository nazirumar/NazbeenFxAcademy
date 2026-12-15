import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Route } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { CourseGrid } from "@/components/courses/course-grid";
import {
  getCategories,
  getLearningPaths,
  getPlannedCourses,
  getPublishedCourses,
} from "@/modules/courses/queries";
import { SOCIAL_IMAGES } from "@/config/visual-assets";

export const metadata: Metadata = {
  title: "Academy — courses & learning paths",
  description:
    "Nazbeen Academy's forex education catalog: published courses with real lessons and quizzes, learning paths, and courses in review — all labelled honestly.",
  alternates: { canonical: "/academy" },
};

/**
 * Public catalog — DB-backed. Published courses are enrollable; courses in
 * review show metadata only with an honest "in review" state.
 */
export default async function AcademyPage(props: PageProps<"/academy">) {
  const searchParams = await props.searchParams;
  const initialCategory = typeof searchParams.category === "string" ? searchParams.category : "all";
  const q = typeof searchParams.q === "string" ? searchParams.q.toLowerCase().slice(0, 80) : "";

  const [published, planned, categories, paths] = await Promise.all([
    getPublishedCourses(),
    getPlannedCourses(),
    getCategories(),
    getLearningPaths(),
  ]);

  let filtered = published;
  if (initialCategory !== "all") {
    filtered = filtered.filter((c) => c.categorySlug === initialCategory);
  }
  const plannedFiltered =
    initialCategory === "all"
      ? planned
      : planned.filter((c) => c.category.slug === initialCategory);
  if (q) {
    filtered = filtered.filter(
      (c) => c.title.toLowerCase().includes(q) || c.shortDescription.toLowerCase().includes(q),
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <PageHeader
        title="The Academy"
        description="Structured forex education — published courses with real lessons and assessments, learning paths, and courses currently in review. Every availability state is honest."
        crumbs={[{ label: "Academy" }]}
      />

      <figure className="mt-8 overflow-hidden rounded-xl border border-border">
        <div className="relative aspect-[3/1]">
          <Image
            src={SOCIAL_IMAGES.promo}
            alt="Nazbeen Academy brand banner about structured forex education"
            fill
            sizes="(max-width: 768px) 90vw, 72rem"
            className="object-cover"
          />
        </div>
        <figcaption className="sr-only">
          Illustrative brand banner — not a course result or performance claim.
        </figcaption>
      </figure>

      {/* Learning paths */}
      <section className="mt-10" aria-labelledby="paths-heading">
        <h2
          id="paths-heading"
          className="flex items-center gap-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase"
        >
          <Route className="size-4" aria-hidden="true" /> Learning paths
        </h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {paths.map((path, index) => {
            const publishedCount = path.courses.filter(
              (c) => c.course.status === "PUBLISHED",
            ).length;
            return (
              <Card key={path.slug}>
                <CardContent className="space-y-2.5 p-5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-medium text-primary">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {publishedCount}/{path.courses.length} courses published
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-foreground">{path.title}</h3>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{path.description}</p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {path.courses.slice(0, 4).map((entry) => (
                      <Badge key={entry.course.id} variant="outline" className="text-[10px]">
                        {entry.course.title}
                      </Badge>
                    ))}
                    {path.courses.length > 4 ? (
                      <Badge variant="outline" className="text-[10px]">
                        +{path.courses.length - 4} more
                      </Badge>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Published courses */}
      <section className="mt-12" aria-labelledby="catalog-heading">
        <h2
          id="catalog-heading"
          className="text-sm font-semibold tracking-wide text-muted-foreground uppercase"
        >
          Published courses — enrollable now
        </h2>

        <form
          className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4"
          role="search"
        >
          <div className="min-w-48 flex-1">
            <label
              htmlFor="academy-q"
              className="mb-1 block text-xs font-medium text-muted-foreground"
            >
              Search
            </label>
            <input
              id="academy-q"
              name="q"
              defaultValue={q}
              placeholder="Course name or topic…"
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="academy-category"
              className="mb-1 block text-xs font-medium text-muted-foreground"
            >
              Category
            </label>
            <select
              id="academy-category"
              name="category"
              defaultValue={initialCategory}
              className="h-9 rounded-md border border-border bg-background px-2 text-sm"
            >
              <option value="all">All categories</option>
              {categories.map((category) => (
                <option key={category.id} value={category.slug}>
                  {category.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-primary"
          >
            Apply
          </button>
        </form>

        <div className="mt-6">
          <CourseGrid courses={filtered} />
        </div>
      </section>

      {/* Courses in review — honest metadata only */}
      {plannedFiltered.length > 0 ? (
        <section className="mt-12" aria-labelledby="planned-heading">
          <h2
            id="planned-heading"
            className="text-sm font-semibold tracking-wide text-muted-foreground uppercase"
          >
            In review — not yet published
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {plannedFiltered.map((course) => (
              <Card key={course.id} className="border-dashed">
                <CardContent className="space-y-2 p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{course.difficulty.toLowerCase()}</Badge>
                    <Badge variant="outline">{course.category.name}</Badge>
                    <Badge variant="secondary" className="text-[10px]">
                      in review
                    </Badge>
                  </div>
                  <h3 className="text-sm font-semibold text-foreground">{course.title}</h3>
                  <p className="line-clamp-3 text-xs text-muted-foreground">
                    {course.shortDescription}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      ) : null}

      <p className="mt-10 text-xs text-muted-foreground">
        Looking for the practice tools? See the{" "}
        <Link href="/tools" className="text-primary underline-offset-4 hover:underline">
          full tool list
        </Link>{" "}
        — availability states there are equally honest.
      </p>
    </div>
  );
}
