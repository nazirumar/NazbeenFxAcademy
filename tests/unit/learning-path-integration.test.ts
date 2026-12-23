import { describe, expect, it } from "vitest";
import { buildAdminCoursesQuery, courseAdminWhere, parseCourseAdminFilters } from "@/modules/courses/admin-filters";
import { dedupePathUsage, summarizePathUsage } from "@/modules/courses/path-usage-helpers";

describe("admin course filters (C7)", () => {
  it("whitelists filters and preserves them in pagination links", () => {
    const filters = parseCourseAdminFilters({
      q: "  price action  ",
      status: "PUBLISHED",
      access: "PREMIUM",
      categoryId: "cat_123",
      page: "2",
    });
    expect(filters).toEqual({
      q: "price action",
      status: "PUBLISHED",
      access: "PREMIUM",
      categoryId: "cat_123",
      page: 2,
    });
    expect(buildAdminCoursesQuery(filters, 3)).toBe(
      "/admin/courses?q=price+action&status=PUBLISHED&access=PREMIUM&categoryId=cat_123&page=3",
    );
  });

  it("drops invalid filter values instead of passing them through", () => {
    const filters = parseCourseAdminFilters({
      q: "x",
      status: "DROP TABLE",
      access: "ALL",
      categoryId: "../../bad",
      page: "-1",
    });
    expect(filters).toEqual({ q: "x", status: undefined, access: undefined, categoryId: undefined, page: 1 });
    expect(courseAdminWhere({ status: "DRAFT", access: "FREE", categoryId: "ok_1", q: "fx" })).toMatchObject({
      status: "DRAFT",
      access: "FREE",
      categoryId: "ok_1",
    });
    expect(courseAdminWhere({ status: "NOPE", access: "NOPE", categoryId: "../bad" })).toEqual({});
  });
});

describe("learning path usage helpers (C7)", () => {
  it("dedupes stage-item and legacy course-list refs by path", () => {
    const refs = dedupePathUsage([
      {
        pathId: "p1",
        title: "Foundations",
        slug: "foundations",
        published: true,
        detail: "Stage: Basics",
        source: "STAGE_ITEM",
      },
      {
        pathId: "p1",
        title: "Foundations",
        slug: "foundations",
        published: true,
        detail: "Course list",
        source: "LEGACY_COURSE",
      },
      {
        pathId: "p2",
        title: "Risk",
        slug: "risk",
        published: false,
        detail: "Course list",
        source: "LEGACY_COURSE",
      },
    ]);

    expect(refs).toHaveLength(2);
    expect(refs[0]).toMatchObject({ pathId: "p1", source: "STAGE_ITEM", detail: "Stage: Basics" });
    expect(refs[1]).toMatchObject({ pathId: "p2", source: "LEGACY_COURSE" });
    expect(summarizePathUsage(refs)).toBe("2 learning paths");
    expect(summarizePathUsage([])).toBe("Not in a learning path");
  });
});
