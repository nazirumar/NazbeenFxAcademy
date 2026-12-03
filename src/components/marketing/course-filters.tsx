"use client";

import { useTransition } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import {
  COURSE_CATEGORIES,
  COURSE_DIFFICULTIES,
  type CourseFilterState,
} from "@/config/academy-data";

const SORT_OPTIONS = [
  { value: "recommended", label: "Recommended" },
  { value: "title", label: "Title (A–Z)" },
  { value: "duration-asc", label: "Duration (short first)" },
  { value: "duration-desc", label: "Duration (long first)" },
] as const;

/**
 * Catalog filter bar (client component). All filtering logic is a pure
 * function in config/academy-data.ts — this component only renders controls
 * and reports state changes upward.
 */
export function CourseFilters({
  filters,
  onChange,
  resultCount,
  totalCount,
}: {
  filters: CourseFilterState;
  onChange: (next: CourseFilterState) => void;
  resultCount: number;
  totalCount: number;
}) {
  const [, startTransition] = useTransition();

  const update = (patch: Partial<CourseFilterState>) => {
    startTransition(() => onChange({ ...filters, ...patch }));
  };

  const isFiltered =
    filters.query !== "" ||
    filters.category !== "all" ||
    filters.difficulty !== "all" ||
    filters.access !== "all" ||
    filters.sort !== "recommended";

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card/60 p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={filters.query}
            onChange={(event) => update({ query: event.target.value })}
            placeholder="Search courses…"
            aria-label="Search courses"
            className="pl-8"
          />
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            update({
              query: "",
              category: "all",
              difficulty: "all",
              access: "all",
              sort: "recommended",
            })
          }
          disabled={!isFiltered}
        >
          <X data-icon="inline-start" className="size-3.5" aria-hidden="true" />
          Reset
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">Category</span>
          <Select
            value={filters.category}
            onValueChange={(value) => update({ category: value as CourseFilterState["category"] })}
          >
            <SelectTrigger className="flex-1" aria-label="Filter by category">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {COURSE_CATEGORIES.map((category) => (
                <SelectItem key={category} value={category}>
                  {category}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>

        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>Difficulty</span>
          <Select
            value={filters.difficulty}
            onValueChange={(value) =>
              update({ difficulty: value as CourseFilterState["difficulty"] })
            }
          >
            <SelectTrigger className="flex-1" aria-label="Filter by difficulty">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All levels</SelectItem>
              {COURSE_DIFFICULTIES.map((difficulty) => (
                <SelectItem key={difficulty} value={difficulty}>
                  {difficulty}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>

        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>Access</span>
          <Select
            value={filters.access}
            onValueChange={(value) => update({ access: value as CourseFilterState["access"] })}
          >
            <SelectTrigger className="flex-1" aria-label="Filter by access">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Free & premium</SelectItem>
              <SelectItem value="free">Free</SelectItem>
              <SelectItem value="premium">Premium</SelectItem>
            </SelectContent>
          </Select>
        </label>

        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>Sort</span>
          <Select
            value={filters.sort}
            onValueChange={(value) => update({ sort: value as CourseFilterState["sort"] })}
          >
            <SelectTrigger className="flex-1" aria-label="Sort courses">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
      </div>

      <p aria-live="polite" className="text-xs text-muted-foreground">
        Showing {resultCount} of {totalCount} planned courses
      </p>
    </div>
  );
}
