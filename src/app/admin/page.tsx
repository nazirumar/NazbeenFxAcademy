import { PageHeader } from "@/components/shared/page-header";
import { FeatureStatusBadge } from "@/components/admin/feature-status-badge";
import { Card, CardContent } from "@/components/ui/card";
import { getFeatureStatuses, getPlatformStats } from "@/modules/admin/queries";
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
  const features = getFeatureStatuses();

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
          <ul className="mt-4 space-y-4">
            {features.map((feature) => (
              <li
                key={feature.name}
                className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
              >
                <div>
                  <p className="text-sm text-foreground">{feature.name}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {feature.detail}
                  </p>
                </div>
                <FeatureStatusBadge status={feature.status} className="shrink-0 sm:mt-0.5" />
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
