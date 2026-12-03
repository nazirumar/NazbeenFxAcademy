import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { SessionClock } from "@/components/tools/session-clock";

export const metadata: Metadata = {
  title: "Forex session clock — Nazbeen Academy",
  description:
    "Sydney, Tokyo, London and New York sessions in their own timezones — daylight-saving aware, with overlaps and countdowns in your local time.",
  alternates: { canonical: "/tools/forex-sessions" },
};

export default function ForexSessionsPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader
        title="Forex session clock"
        description="Which sessions are open right now, when do they open or close in your timezone, and where do they overlap? Times are derived from each session's IANA timezone — daylight saving handled by construction."
        crumbs={[{ label: "Home", href: "/" }, { label: "Trading tools", href: "/tools" }, { label: "Sessions" }]}
      />
      <div className="mt-8">
        <SessionClock />
      </div>
    </div>
  );
}
