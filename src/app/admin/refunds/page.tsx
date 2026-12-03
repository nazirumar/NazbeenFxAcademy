import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";
import { formatMinor } from "@/modules/billing/money";

export const metadata = { title: "Refunds — Nazbeen Academy Admin" };

const STATUS_STYLES: Record<string, string> = {
  PROCESSED: "bg-success/15 text-success ring-1 ring-success/30",
  PENDING: "bg-warning/15 text-warning ring-1 ring-warning/30",
  FAILED: "bg-destructive/15 text-destructive ring-1 ring-destructive/30",
};

export default async function AdminRefundsPage() {
  await requireMinimumRole("ADMIN", "/admin/refunds");
  const refunds = await db.refund.findMany({
    orderBy: { requestedAt: "desc" },
    take: 50,
    select: {
      id: true, amountMinor: true, currency: true, status: true, reason: true,
      providerRefundId: true, requestedAt: true, processedAt: true,
      payment: { select: { reference: true, user: { select: { email: true } } } },
      requestedBy: { select: { email: true } },
    },
  });
  const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Refunds"
        description="Provider-confirmed refunds only — a refund is PROCESSED when Paystack confirms it, never before. Original payment history is preserved (PARTIALLY_REFUNDED/REFUNDED)."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Refunds" }]}
      />
      {refunds.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          No refunds yet. Refunds are requested from a payment&apos;s detail page.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3 font-medium">Requested</th>
                <th className="px-4 py-3 font-medium">Payment</th>
                <th className="px-4 py-3 font-medium">Student</th>
                <th className="px-4 py-3 font-medium">Amount</th>
                <th className="px-4 py-3 font-medium">Reason</th>
                <th className="px-4 py-3 font-medium">By</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {refunds.map((refund) => (
                <tr key={refund.id} className="border-b border-border/60 last:border-b-0">
                  <td className="px-4 py-3 text-muted-foreground">{dateFormatter.format(refund.requestedAt)}</td>
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{refund.payment.reference}</td>
                  <td className="px-4 py-3 text-foreground">{refund.payment.user.email}</td>
                  <td className="px-4 py-3 tabular-nums text-foreground">{formatMinor(refund.amountMinor, refund.currency)}</td>
                  <td className="px-4 py-3 max-w-64 truncate text-xs text-muted-foreground" title={refund.reason}>{refund.reason}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{refund.requestedBy?.email ?? "—"}</td>
                  <td className="px-4 py-3"><Badge variant="secondary" className={STATUS_STYLES[refund.status] ?? ""}>{refund.status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
