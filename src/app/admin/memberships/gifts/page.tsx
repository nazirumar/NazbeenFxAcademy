import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";
import { formatMinor } from "@/modules/billing/money";

export const metadata = { title: "Gift memberships — Nazbeen Academy Admin" };

const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

/**
 * Gift memberships are fulfilled only from verified payments. This page is
 * read-only: redemption and expiry are handled by the member flow and the
 * scheduled maintenance job; refunds revoke gifts automatically.
 */
export default async function AdminGiftsPage() {
  await requireMinimumRole("ADMIN", "/admin/memberships/gifts");

  const [gifts, counts] = await Promise.all([
    db.giftMembership.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        code: true,
        status: true,
        recipientEmail: true,
        recipientName: true,
        purchasedAt: true,
        redeemedAt: true,
        expiresAt: true,
        purchaser: { select: { name: true, email: true } },
        redeemedBy: { select: { email: true } },
        plan: { select: { name: true, interval: true, amountMinor: true, currency: true } },
      },
    }),
    db.giftMembership.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);

  const byStatus = new Map(counts.map((row) => [row.status, row._count._all]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Gift memberships"
        description="Gifts purchased for someone else. The buyer's access is not activated; the recipient redeems the code from their own account and the membership starts then."
        crumbs={[
          { label: "Admin", href: "/admin" },
          { label: "Memberships", href: "/admin/memberships" },
          { label: "Gifts" },
        ]}
        actions={
          <Button size="sm" variant="outline" asChild>
            <Link href="/admin/memberships/coupons">Coupons</Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
        {(["PAID", "REDEEMED", "EXPIRED", "REFUNDED"] as const).map((status) => (
          <Card key={status}>
            <CardContent className="p-5">
              <p className="text-xs text-muted-foreground">{status.toLowerCase()}</p>
              <p className="mt-1 text-xl font-semibold text-foreground">
                {byStatus.get(status) ?? 0}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardContent className="p-5">
          <h2 className="text-sm font-semibold text-foreground">Recent gifts</h2>
          {gifts.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No gifts purchased yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {gifts.map((gift) => (
                <li
                  key={gift.id}
                  className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-foreground">{gift.code}</span>
                      <Badge variant={gift.status === "PAID" ? "secondary" : "outline"}>
                        {gift.status}
                      </Badge>
                      <span className="text-muted-foreground">
                        {gift.plan.name} · {formatMinor(gift.plan.amountMinor, gift.plan.currency)}
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      From {gift.purchaser.name ?? gift.purchaser.email} to{" "}
                      {gift.recipientName ?? gift.recipientEmail}
                      {gift.redeemedBy ? ` · redeemed by ${gift.redeemedBy.email}` : ""}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {gift.purchasedAt
                        ? `Purchased ${dateFormatter.format(gift.purchasedAt)}`
                        : "Payment pending"}
                      {gift.redeemedAt
                        ? ` · Redeemed ${dateFormatter.format(gift.redeemedAt)}`
                        : ""}
                      {gift.status === "PAID"
                        ? ` · Redeem by ${dateFormatter.format(gift.expiresAt)}`
                        : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
