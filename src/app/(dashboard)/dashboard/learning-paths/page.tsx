import { redirect } from "next/navigation";

export const metadata = { title: "Learning Paths — Nazbeen Academy" };

/**
 * Legacy student learning-paths entry. The canonical student surface is the
 * stage/item roadmap at /dashboard/learning/roadmap (backed by the Phase 12
 * LearningPathStage/LearningPathItem engine and LearningPathEnrollment).
 */
export default function LegacyLearningPathsPage() {
  redirect("/dashboard/learning/roadmap");
}
