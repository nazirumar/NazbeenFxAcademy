import { PageHeader } from "@/components/shared/page-header";
import { EconomicNewsFeed } from "@/components/tools/economic-news-feed";
import { requireAuthenticatedUser } from "@/lib/authorization";

export const metadata = { title: "Economic news — Nazbeen Academy" };

/**
 * Dashboard news hub. The events are scraped by the server-side browser script
 * and stored in Postgres; this page only reads them through the public API. It
 * shows exactly when each source was last observed so nothing pretends to be
 * live.
 */
export default async function DashboardNewsPage() {
  await requireAuthenticatedUser("/dashboard/news");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Economic news"
        description="High-impact EUR and USD releases collected from the MyFXBook and ForexFactory economic calendars. Only higher-impact events are kept; all times are shown in UTC."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "News" }]}
      />
      <EconomicNewsFeed days={30} />
    </div>
  );
}
