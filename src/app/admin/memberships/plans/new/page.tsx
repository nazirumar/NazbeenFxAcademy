import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { PlanCreateForm } from "@/components/billing/plan-create-form";
import { requireMinimumRole } from "@/lib/authorization";
import { ENTITLEMENT_CATALOG } from "@/modules/billing/entitlements";

export const metadata = { title: "New plan — Nazbeen Academy Admin" };

export default async function AdminNewPlanPage() {
  await requireMinimumRole("ADMIN", "/admin/memberships/plans");
  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <PageHeader
        title="New membership plan"
        description="Amounts are stored as integer minor units (kobo for NGN). Leave the amount empty to keep checkout closed until pricing is decided."
        crumbs={[
          { label: "Admin", href: "/admin" },
          { label: "Memberships", href: "/admin/memberships" },
          { label: "Plans", href: "/admin/memberships/plans" },
          { label: "New" },
        ]}
      />
      <Card>
        <CardContent className="p-6">
          <PlanCreateForm features={Object.entries(ENTITLEMENT_CATALOG).map(([key, value]) => ({ key, label: value.label, implemented: value.implemented }))} />
        </CardContent>
      </Card>
    </div>
  );
}
