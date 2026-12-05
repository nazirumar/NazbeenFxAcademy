import { redirect } from "next/navigation";

/**
 * Legacy Strategy Lab route. The real, working strategy manager lives with the
 * journal (it owns the trade classification data), so old bookmarks and any
 * stale navigation link land there instead of a dead empty page.
 */
export default function StrategyLibraryPage() {
  redirect("/dashboard/journal/strategies");
}
