export interface PathUsageRef {
  pathId: string;
  title: string;
  slug: string;
  published: boolean;
  detail: string;
  source: "STAGE_ITEM" | "LEGACY_COURSE";
}

/**
 * A course can appear in the canonical stage-item engine (LearningPathItem)
 * and/or in the older course-list join (LearningPathCourse) still read by
 * marketing surfaces. Collapse duplicates by path, preferring stage items.
 */
export function dedupePathUsage(refs: PathUsageRef[]): PathUsageRef[] {
  const byPath = new Map<string, PathUsageRef>();
  for (const ref of refs) {
    const existing = byPath.get(ref.pathId);
    if (!existing) {
      byPath.set(ref.pathId, { ...ref });
      continue;
    }
    if (existing.source === "STAGE_ITEM" && ref.source === "LEGACY_COURSE") continue;
    const details = new Set(
      [existing.detail, ref.detail]
        .map((d) => d.trim())
        .filter((d) => d.length > 0 && d !== "Course list"),
    );
    byPath.set(ref.pathId, {
      ...ref,
      source: existing.source === "STAGE_ITEM" || ref.source === "STAGE_ITEM" ? "STAGE_ITEM" : "LEGACY_COURSE",
      detail: Array.from(details).join(" · ") || "Course list",
    });
  }
  return Array.from(byPath.values()).sort((a, b) => a.title.localeCompare(b.title));
}

export function summarizePathUsage(refs: PathUsageRef[]): string {
  if (refs.length === 0) return "Not in a learning path";
  return `${refs.length} learning path${refs.length === 1 ? "" : "s"}`;
}
