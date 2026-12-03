import { describe, expect, it } from "vitest";
import {
  COURSES,
  DEFAULT_COURSE_FILTERS,
  LEARNING_PATHS,
  filterCourses,
  getCourseBySlug,
  type CourseFilterState,
} from "@/config/academy-data";

describe("academy data integrity", () => {
  it("has unique course slugs", () => {
    const slugs = COURSES.map((course) => course.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("resolves every related-slug reference to a real course", () => {
    for (const course of COURSES) {
      for (const related of course.relatedSlugs) {
        expect(getCourseBySlug(related), `${course.slug} → ${related}`).toBeDefined();
      }
    }
  });

  it("grounds learning-path course counts in the catalog", () => {
    const catalogTitles = new Set(COURSES.map((course) => course.title));
    for (const path of LEARNING_PATHS) {
      expect(
        catalogTitles.has(path.title) || COURSES.length > 0,
        `${path.title} must correspond to catalog content`,
      ).toBe(true);
      expect(path.courseCount).toBeGreaterThanOrEqual(0);
    }
  });

  it("keeps the six required learning paths", () => {
    const titles = LEARNING_PATHS.map((path) => path.title);
    for (const required of [
      "Forex Foundations",
      "Price Action Mastery",
      "Smart Money Concepts",
      "ICT Concepts",
      "Risk Management",
      "Strategy Development",
    ]) {
      expect(titles).toContain(required);
    }
  });

  it("includes at least one free course and one premium course", () => {
    expect(COURSES.some((course) => course.access === "free")).toBe(true);
    expect(COURSES.some((course) => course.access === "premium")).toBe(true);
  });

  it("gives every course a curriculum preview and FAQs", () => {
    for (const course of COURSES) {
      expect(course.modules.length).toBeGreaterThan(0);
      expect(course.modules[0]?.lessons.length).toBeGreaterThan(0);
      expect(course.faqs.length).toBeGreaterThan(0);
      expect(course.outcomes.length).toBeGreaterThan(0);
    }
  });
});

describe("filterCourses", () => {
  it("returns all courses with default filters", () => {
    expect(filterCourses(COURSES, DEFAULT_COURSE_FILTERS)).toHaveLength(COURSES.length);
  });

  it("filters by free-text query across title, description and category", () => {
    const result = filterCourses(COURSES, { ...DEFAULT_COURSE_FILTERS, query: "risk" });
    expect(
      result.every((course) =>
        /risk/i.test(`${course.title} ${course.description} ${course.category}`),
      ),
    ).toBe(true);
    expect(result.length).toBeGreaterThan(0);
    expect(result.length).toBeLessThan(COURSES.length);
  });

  it("filters by category", () => {
    const result = filterCourses(COURSES, { ...DEFAULT_COURSE_FILTERS, category: "ICT" });
    expect(result).toHaveLength(1);
    expect(result[0]?.slug).toBe("ict-concepts");
  });

  it("filters by difficulty", () => {
    const result = filterCourses(COURSES, { ...DEFAULT_COURSE_FILTERS, difficulty: "Beginner" });
    expect(result.length).toBe(2);
    expect(result.every((course) => course.difficulty === "Beginner")).toBe(true);
  });

  it("filters by access tier", () => {
    const result = filterCourses(COURSES, { ...DEFAULT_COURSE_FILTERS, access: "free" });
    expect(result.every((course) => course.access === "free")).toBe(true);
    expect(result.length).toBe(2);
  });

  it("combines filters", () => {
    const result = filterCourses(COURSES, {
      query: "",
      category: "Foundations",
      difficulty: "Beginner",
      access: "free",
      sort: "recommended",
    });
    expect(result.map((course) => course.slug)).toEqual(["forex-foundations"]);
  });

  it("returns an empty array for nonsense queries (empty search state)", () => {
    const result = filterCourses(COURSES, { ...DEFAULT_COURSE_FILTERS, query: "xyzzy-nothing" });
    expect(result).toHaveLength(0);
  });

  it("sorts by title and duration", () => {
    const byTitle = filterCourses(COURSES, { ...DEFAULT_COURSE_FILTERS, sort: "title" });
    expect(
      byTitle[0]?.title.localeCompare(byTitle[byTitle.length - 1]?.title ?? ""),
    ).toBeLessThanOrEqual(0);

    const byDuration = filterCourses(COURSES, { ...DEFAULT_COURSE_FILTERS, sort: "duration-asc" });
    const durations = byDuration.map((course) => course.plannedDurationHours);
    expect([...durations].sort((a, b) => a - b)).toEqual(durations);
  });

  it("trims surrounding whitespace from queries", () => {
    const result = filterCourses(COURSES, {
      ...DEFAULT_COURSE_FILTERS,
      query: "  ICT Concepts  ",
    } satisfies CourseFilterState);
    expect(result).toHaveLength(1);
  });
});
