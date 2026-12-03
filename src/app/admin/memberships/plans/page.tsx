import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PlanPriceForm, PlanStatusForm } from "@/components/billing/plan-admin-forms";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";
import { formatMinor } from "@/modules/billing/money";
import { ENTITLEMENT_CATALOG } from "@/modules/billing/entitlements";

export const metadata = { title: "Membership plans — Nazbeen Academy Admin" };

export default async function AdminPlansPage() {
  await requireMinimumRole("ADMIN", "/admin/memberships/plans");
  const plans = await db.membershipPlan.findMany({ orderBy: { displayOrder: "asc" } });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Membership plans"
        description="Pricing is configured here and stored in integer minor units (kobo). Recurring plans sync to the provider when configured; unset prices keep checkout closed."
        crumbs={[
          { label: "Admin", href: "/admin" },
          { label: "Memberships", href: "/admin/memberships" },
          { label: "Plans" },
        ]}
        actions={
          <Button size="sm" asChild>
            <Link href="/admin/memberships/plans/new"><Plus className="size-3.5" aria-hidden="true" /> New plan</Link>
          </Button>
        }
      />
      <div className="grid gap-4 md:grid-cols-2">
        {plans.map((plan) => {
          const features = Array.isArray(plan.features) ? (plan.features.filter((f) => typeof f === "string") as string[]) : [];
          return (
            <Card key={plan.id}>
              <CardContent className="space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">{plan.name} <span className="font-mono text-xs text-muted-foreground">/{plan.slug}</span></h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {plan.interval === "ONE_TIME" ? "One-time" : plan.interval.toLowerCase()} · {plan.currency} ·{" "}
                      {plan.providerPlanCode ? `provider code ${plan.providerPlanCode}` : "not synced"}
                    </p>
                  </div>
                  <Badge variant={plan.status === "ACTIVE" ? "secondary" : "outline"} className={plan.status === "ACTIVE" ? "bg-success/15 text-success ring-1 ring-success/30" : ""}>
                    {plan.status}
                  </Badge>
                </div>
                <ul className="text-xs text-muted-foreground">
                  {features.map((key) => (
                    <li key={key}>· {ENTITLEMENT_CATALOG[key as keyof typeof ENTITLEMENT_CATALOG]?.label ?? key}</li>
                  ))}
                </ul>
                <p className="text-sm tabular-nums text-foreground">
                  Current price: {plan.amountMinor > 0 ? formatMinor(plan.amountMinor, plan.currency) : "not set (checkout closed)"}
                </p>
                <div className="space-y-3 border-t border-border pt-3">
                  <PlanPriceForm planId={plan.id} amountMinor={plan.amountMinor} />
                  <PlanStatusForm planId={plan.id} status={plan.status} />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
