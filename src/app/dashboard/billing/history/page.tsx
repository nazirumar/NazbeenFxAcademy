import { Receipt } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getBillingOverview } from "@/modules/billing/queries";
import { formatMinor } from "@/modules/billing/money";

export const metadata = { title: "Billing history — Nazbeen Academy" };

const STATUS_STYLES: Record<string, string> = {
  SUCCESS: "bg-success/15 text-success ring-1 ring-success/30",
  PENDING: "bg-warning/15 text-warning ring-1 ring-warning/30",
  FAILED: "bg-destructive/15 text-destructive ring-1 ring-destructive/30",
  ABANDONED: "bg-muted text-muted-foreground",
  REFUNDED: "bg-muted text-muted-foreground",
  PARTIALLY_REFUNDED: "bg-warning/15 text-warning ring-1 ring-warning/30",
};

export default async function BillingHistoryPage() {
  const user = await requireAuthenticatedUser("/dashboard/billing/history");
  const { payments } = await getBillingOverview(user.id);
  const dateTimeFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Billing history"
        description="Every checkout attempt and its verified outcome. Pending transactions are never counted as paid."
        crumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Billing", href: "/dashboard/billing" },
          { label: "History" },
        ]}
      />
      {payments.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          No payment attempts yet.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Plan</th>
                <th className="px-4 py-3 font-medium">Amount</th>
                <th className="px-4 py-3 font-medium">Reference</th>
                <th className="px-4 py-3 font-medium">Method</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((payment) => (
                <tr key={payment.id} className="border-b border-border/60 last:border-b-0">
                  <td className="px-4 py-3 text-muted-foreground">{dateTimeFormatter.format(payment.createdAt)}</td>
                  <td className="px-4 py-3 text-foreground">{payment.plan?.name ?? "—"}</td>
                  <td className="px-4 py-3 tabular-nums text-foreground">
                    {formatMinor(payment.amountPaidMinor ?? payment.amountMinor, payment.currency)}
                    {payment.refundedMinor > 0 ? (
                      <span className="ml-1 text-xs text-muted-foreground">(−{formatMinor(payment.refundedMinor, payment.currency)})</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{payment.reference}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {payment.channel ?? "—"}
                    {payment.authorizationLast4 ? ` ·•••• ${payment.authorizationLast4}` : ""}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant="secondary" className={STATUS_STYLES[payment.status] ?? ""}>{payment.status}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Receipt className="size-3.5" aria-hidden="true" />
        Receipts: Paystack emails the official receipt to your account email. This table is the platform&apos;s own verified record.
      </p>
    </div>
  );
}
