"use client";

import { useMemo, useState } from "react";
import { SearchX } from "lucide-react";
import { CourseCard } from "@/components/marketing/course-card";
import { CourseFilters } from "@/components/marketing/course-filters";
import { EmptyState } from "@/components/shared/empty-state";
import {
  DEFAULT_COURSE_FILTERS,
  filterCourses,
  type Course,
  type CourseFilterState,
} from "@/config/academy-data";

/**
 * Client filter island for the academy catalog. Filtering/sorting is a pure
 * function (config/academy-data.ts); this component owns the UI state only.
 * A resettable "loading" transition is simulated via useTransition in the
 * filters; the grid itself renders from typed sample data synchronously.
 */
export function AcademyCatalog({
  courses,
  initialCategory = "all",
}: {
  courses: readonly Course[];
  initialCategory?: CourseFilterState["category"];
}) {
  const [filters, setFilters] = useState<CourseFilterState>({
    ...DEFAULT_COURSE_FILTERS,
    category: initialCategory,
  });

  const filtered = useMemo(() => filterCourses(courses, filters), [courses, filters]);

  return (
    <div className="space-y-6">
      <CourseFilters
        filters={filters}
        onChange={setFilters}
        resultCount={filtered.length}
        totalCount={courses.length}
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No courses match your search"
          description="Try a different keyword, or reset the filters to see the full planned catalog."
          action={
            <button
              type="button"
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
              onClick={() => setFilters({ ...DEFAULT_COURSE_FILTERS })}
            >
              Reset filters
            </button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((course) => (
            <CourseCard key={course.slug} course={course} />
          ))}
        </div>
      )}
    </div>
  );
}
