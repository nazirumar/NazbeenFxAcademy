import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { EconomicCalendar } from "@/components/tools/economic-calendar";
import { EconomicNewsFeed } from "@/components/tools/economic-news-feed";

export const metadata: Metadata = {
  title: "Economic calendar — Nazbeen Academy",
  description:
    "Upcoming economic events from a documented provider, cached per its terms and displayed in your timezone — or an honest unavailable state when no provider is configured.",
  alternates: { canonical: "/tools/economic-calendar" },
};

export default function EconomicCalendarPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader
        title="Economic calendar"
        description="High-impact releases move the market you are learning to trade. Data comes from a documented provider through a server-side adapter — no events are ever invented, and the source and fetch time are always shown."
        crumbs={[{ label: "Home", href: "/" }, { label: "Trading tools", href: "/tools" }, { label: "Economic calendar" }]}
      />
      <div className="mt-8 space-y-10">
        <EconomicCalendar />
        <section aria-labelledby="high-impact-news">
          <h2 id="high-impact-news" className="mb-4 text-lg font-semibold text-foreground">
            High-impact EUR/USD news
          </h2>
          <EconomicNewsFeed days={30} />
        </section>
      </div>
    </div>
  );
}
