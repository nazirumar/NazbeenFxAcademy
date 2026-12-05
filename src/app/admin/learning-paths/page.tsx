import { redirect } from "next/navigation";

/**
 * Legacy learning-path admin entry. The real, database-backed path manager
 * lives at /admin/learning/paths (stages, items, prerequisites, publish), so
 * old bookmarks and stale navigation land there instead of a static copy of
 * configuration that no longer reflects the platform.
 */
export default function AdminLearningPathsPage() {
  redirect("/admin/learning/paths");
}
