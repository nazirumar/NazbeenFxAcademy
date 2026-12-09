import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CouponCreateForm, CouponStatusForm } from "@/components/billing/coupon-admin-forms";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";
import { formatMinor } from "@/modules/billing/money";

export const metadata = { title: "Coupons — Nazbeen Academy Admin" };

const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

/**
 * Coupon administration. Discounts are enforced server-side at checkout; this
 * page only creates and deactivates them. Codes that would reduce a plan to
 * zero are refused because the provider cannot charge a zero amount.
 */
export default async function AdminCouponsPage() {
  await requireMinimumRole("ADMIN", "/admin/memberships/coupons");

  const [coupons, plans, redemptions] = await Promise.all([
    db.coupon.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        code: true,
        description: true,
        kind: true,
        percentOff: true,
        amountOffMinor: true,
        planSlugs: true,
        maxRedemptions: true,
        maxRedemptionsPerUser: true,
        startsAt: true,
        endsAt: true,
        status: true,
        createdAt: true,
      },
    }),
    db.membershipPlan.findMany({
      orderBy: { displayOrder: "asc" },
      select: { slug: true, name: true, interval: true, isPublic: true },
    }),
    db.couponRedemption.groupBy({
      by: ["couponId"],
      _count: { _all: true },
      _sum: { amountOffMinor: true },
    }),
  ]);

  const usage = new Map(
    redemptions.map((row) => [
      row.couponId,
      { count: row._count._all, discountMinor: row._sum.amountOffMinor ?? 0 },
    ]),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Coupons"
        description="Discount codes applied at checkout. Amounts are calculated on the server and the discounted total is what the payment provider charges."
        crumbs={[
          { label: "Admin", href: "/admin" },
          { label: "Memberships", href: "/admin/memberships" },
          { label: "Coupons" },
        ]}
        actions={
          <Button size="sm" variant="outline" asChild>
            <Link href="/admin/memberships/plans">Manage plans</Link>
          </Button>
        }
      />

      <Card>
        <CardContent className="p-5">
          <h2 className="text-sm font-semibold text-foreground">Create a coupon</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Percent codes must leave a positive payable amount. Redemption limits count fulfilled
            uses plus checkouts started in the last 30 minutes.
          </p>
          <div className="mt-4 max-w-3xl">
            <CouponCreateForm plans={plans.filter((plan) => plan.isPublic)} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-5">
          <h2 className="text-sm font-semibold text-foreground">All coupons</h2>
          {coupons.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No coupons yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {coupons.map((coupon) => {
                const used = usage.get(coupon.id);
                const off =
                  coupon.kind === "PERCENT"
                    ? `${coupon.percentOff ?? 0}% off`
                    : `${formatMinor(coupon.amountOffMinor ?? 0, "NGN")} off`;
                const target =
                  coupon.planSlugs.length === 0 ? "All public plans" : coupon.planSlugs.join(", ");
                return (
                  <li
                    key={coupon.id}
                    className="flex flex-wrap items-start justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-foreground">
                          {coupon.code}
                        </span>
                        <Badge variant="outline">{off}</Badge>
                        <Badge
                          variant={coupon.status === "ACTIVE" ? "secondary" : "outline"}
                          className={
                            coupon.status === "ACTIVE"
                              ? "bg-success/15 text-success ring-1 ring-success/30"
                              : ""
                          }
                        >
                          {coupon.status}
                        </Badge>
                      </p>
                      {coupon.description ? (
                        <p className="mt-1 text-xs text-muted-foreground">{coupon.description}</p>
                      ) : null}
                      <p className="mt-1 text-xs text-muted-foreground">
                        {target} · {used?.count ?? 0} redeemed
                        {used?.discountMinor
                          ? ` (${formatMinor(used.discountMinor, "NGN")} discounted)`
                          : ""}{" "}
                        ·{" "}
                        {coupon.maxRedemptions === null
                          ? "unlimited total"
                          : `limit ${coupon.maxRedemptions}`}{" "}
                        · {coupon.maxRedemptionsPerUser} per account
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {coupon.startsAt
                          ? `Starts ${dateFormatter.format(coupon.startsAt)}`
                          : "No start date"}
                        {coupon.endsAt
                          ? ` · Ends ${dateFormatter.format(coupon.endsAt)}`
                          : " · No end date"}
                      </p>
                    </div>
                    <CouponStatusForm
                      couponId={coupon.id}
                      code={coupon.code}
                      status={coupon.status}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
