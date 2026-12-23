import "server-only";
import { db } from "@/lib/db";
import { dedupePathUsage, type PathUsageRef } from "@/modules/courses/path-usage-helpers";

export { dedupePathUsage, summarizePathUsage, type PathUsageRef } from "@/modules/courses/path-usage-helpers";

/** Real path memberships for one course, deduplicated across both representations. */
export async function getCoursePathUsage(courseId: string): Promise<PathUsageRef[]> {
  const [items, legacy] = await Promise.all([
    db.learningPathItem.findMany({
      where: { courseId },
      select: {
        stage: { select: { title: true, path: { select: { id: true, title: true, slug: true, published: true } } } },
      },
    }),
    db.learningPathCourse.findMany({
      where: { courseId },
      select: { path: { select: { id: true, title: true, slug: true, published: true } } },
    }),
  ]);
  return dedupePathUsage([
    ...items.map((item): PathUsageRef => ({
      pathId: item.stage.path.id,
      title: item.stage.path.title,
      slug: item.stage.path.slug,
      published: item.stage.path.published,
      detail: `Stage: ${item.stage.title}`,
      source: "STAGE_ITEM",
    })),
    ...legacy.map((entry): PathUsageRef => ({
      pathId: entry.path.id,
      title: entry.path.title,
      slug: entry.path.slug,
      published: entry.path.published,
      detail: "Course list",
      source: "LEGACY_COURSE",
    })),
  ]);
}

/** Batched path usage for admin course lists. */
export async function getCoursePathUsageMap(courseIds: string[]): Promise<Map<string, PathUsageRef[]>> {
  const map = new Map<string, PathUsageRef[]>();
  if (courseIds.length === 0) return map;
  const [items, legacy] = await Promise.all([
    db.learningPathItem.findMany({
      where: { courseId: { in: courseIds } },
      select: {
        courseId: true,
        stage: { select: { title: true, path: { select: { id: true, title: true, slug: true, published: true } } } },
      },
    }),
    db.learningPathCourse.findMany({
      where: { courseId: { in: courseIds } },
      select: {
        courseId: true,
        path: { select: { id: true, title: true, slug: true, published: true } },
      },
    }),
  ]);
  const raw = new Map<string, PathUsageRef[]>();
  const push = (courseId: string, ref: PathUsageRef) => {
    const list = raw.get(courseId) ?? [];
    list.push(ref);
    raw.set(courseId, list);
  };
  for (const item of items) {
    if (!item.courseId) continue;
    push(item.courseId, {
      pathId: item.stage.path.id,
      title: item.stage.path.title,
      slug: item.stage.path.slug,
      published: item.stage.path.published,
      detail: `Stage: ${item.stage.title}`,
      source: "STAGE_ITEM",
    });
  }
  for (const entry of legacy) {
    push(entry.courseId, {
      pathId: entry.path.id,
      title: entry.path.title,
      slug: entry.path.slug,
      published: entry.path.published,
      detail: "Course list",
      source: "LEGACY_COURSE",
    });
  }
  for (const [courseId, refs] of raw) map.set(courseId, dedupePathUsage(refs));
  return map;
}
