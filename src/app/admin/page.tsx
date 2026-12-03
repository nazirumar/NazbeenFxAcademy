import { PageHeader } from "@/components/shared/page-header";
import { AvailabilityBadge } from "@/components/shared/availability-badge";
import { Card, CardContent } from "@/components/ui/card";
import { getPlatformStats } from "@/modules/admin/queries";
import { requireAuthenticatedUser } from "@/lib/authorization";

const statCards = [
  { key: "totalUsers", label: "Total accounts" },
  { key: "activeUsers", label: "Active accounts" },
  { key: "students", label: "Students" },
  { key: "admins", label: "Admins & super admins" },
  { key: "verifiedEmails", label: "Verified emails" },
  { key: "profiles", label: "Profiles" },
] as const;

export default async function AdminOverviewPage() {
  await requireAuthenticatedUser("/admin");
  const stats = await getPlatformStats();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform overview"
        description="Live counts computed from the database on every load — nothing cached from demos."
        crumbs={[{ label: "Admin" }]}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {statCards.map(({ key, label }) => (
          <Card key={key}>
            <CardContent className="p-5">
              <p className="text-xs font-medium text-muted-foreground">{label}</p>
              <p className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground">
                {stats[key]}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">Feature status</h2>
          <ul className="mt-4 space-y-3">
            {[
              { name: "Accounts, auth & sessions", status: "live" as const },
              { name: "Roles & server-side authorization", status: "live" as const },
              { name: "Course & lesson management", status: "in-development" as const },
              { name: "Memberships & payments (Paystack)", status: "in-development" as const },
              { name: "Community & moderation tools", status: "in-development" as const },
              { name: "AI tutor configuration", status: "in-development" as const },
            ].map((item) => (
              <li key={item.name} className="flex items-center justify-between gap-3 text-sm">
                <span className="text-muted-foreground">{item.name}</span>
                <AvailabilityBadge status={item.status} />
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
