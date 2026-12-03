import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { liveOverviewMetrics } from "@/modules/live/sessions";

const LINKS = [
  { href: "/admin/live/sessions", label: "Sessions", description: "All sessions with lifecycle management." },
  { href: "/admin/live/instructors", label: "Instructors", description: "Instructor roster and real session workload." },
  { href: "/admin/live/registrations", label: "Registrations", description: "Recent registrations and waitlists." },
  { href: "/admin/live/attendance", label: "Attendance", description: "Attendance records and methods." },
  { href: "/admin/live/providers", label: "Providers", description: "Meeting providers and domain allowlists." },
  { href: "/admin/live/settings", label: "Settings", description: "Session categories." },
];

/** Admin live-learning overview — every number is a real DB count. */
export default async function AdminLivePage() {
  const metrics = await liveOverviewMetrics();
  return (
    <div className="space-y-6">
      <PageHeader
        title="Live learning"
        description="Sessions, registrations, attendance and providers across the academy."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Live Learning" }]}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Total sessions", value: metrics.total },
          { label: "Upcoming", value: metrics.upcoming },
          { label: "Live now", value: metrics.live },
          { label: "Completed", value: metrics.completed },
          { label: "Cancelled", value: metrics.cancelled },
          { label: "Active registrations", value: metrics.registrations },
          { label: "Attendance records", value: metrics.attended },
          { label: "Replays available", value: metrics.replaysAvailable },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="p-4">
              <p className="text-2xl font-semibold tabular-nums">{stat.value}</p>
              <p className="text-xs text-muted-foreground">{stat.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <ul className="grid gap-3 sm:grid-cols-2">
        {LINKS.map((link) => (
          <li key={link.href} className="rounded-xl border border-border bg-surface p-4">
            <h2 className="text-sm font-semibold">
              <Link href={link.href} className="hover:text-primary hover:underline">{link.label}</Link>
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{link.description}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
