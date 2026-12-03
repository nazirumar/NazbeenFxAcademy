import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { PaymentAdminActions } from "@/components/billing/payment-admin-actions";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";
import { formatMinor } from "@/modules/billing/money";

export const metadata = { title: "Payment detail — Nazbeen Academy Admin" };

export default async function AdminPaymentDetailPage(props: PageProps<"/admin/payments/[id]">) {
  await requireMinimumRole("ADMIN", "/admin/payments");
  const { id } = await props.params;

  const payment = await db.payment.findUnique({
    where: { id },
    select: {
      id: true, reference: true, providerTransactionId: true, status: true,
      amountMinor: true, amountPaidMinor: true, feesMinor: true, currency: true,
      channel: true, gatewayResponse: true, authorizationBrand: true, authorizationLast4: true,
      createdAt: true, paidAt: true, verifiedAt: true, failedAt: true, failureReason: true,
      refundedMinor: true, metadata: true,
      user: { select: { email: true, name: true } },
      plan: { select: { name: true, slug: true } },
      refunds: { orderBy: { requestedAt: "desc" }, select: { id: true, amountMinor: true, status: true, reason: true, providerRefundId: true, requestedAt: true } },
    },
  });
  if (!payment) notFound();
  const dateTimeFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Payment ${payment.reference}`}
        description={`${payment.user.name ?? payment.user.email} · ${payment.plan?.name ?? "no plan"}`}
        crumbs={[
          { label: "Admin", href: "/admin" },
          { label: "Payments", href: "/admin/payments" },
          { label: "Detail" },
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="p-5">
            <h2 className="text-sm font-semibold text-foreground">Record</h2>
            <dl className="mt-3 grid grid-cols-[10rem_1fr] gap-x-3 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">Status</dt>
              <dd><Badge variant="secondary">{payment.status}</Badge></dd>
              <dt className="text-muted-foreground">Expected</dt>
              <dd className="text-foreground tabular-nums">{formatMinor(payment.amountMinor, payment.currency)}</dd>
              <dt className="text-muted-foreground">Paid</dt>
              <dd className="text-foreground tabular-nums">{payment.amountPaidMinor !== null ? formatMinor(payment.amountPaidMinor, payment.currency) : "—"}</dd>
              <dt className="text-muted-foreground">Fees</dt>
              <dd className="text-foreground tabular-nums">{payment.feesMinor !== null ? formatMinor(payment.feesMinor, payment.currency) : "—"}</dd>
              <dt className="text-muted-foreground">Provider txn</dt>
              <dd className="font-mono text-xs text-foreground">{payment.providerTransactionId ?? "—"}</dd>
              <dt className="text-muted-foreground">Channel</dt>
              <dd className="text-foreground">{payment.channel ?? "—"}</dd>
              <dt className="text-muted-foreground">Card</dt>
              <dd className="text-foreground">{payment.authorizationBrand ? `${payment.authorizationBrand} ••••${payment.authorizationLast4 ?? ""}` : "—"}</dd>
              <dt className="text-muted-foreground">Created</dt>
              <dd className="text-foreground">{dateTimeFormatter.format(payment.createdAt)}</dd>
              <dt className="text-muted-foreground">Paid at</dt>
              <dd className="text-foreground">{payment.paidAt ? dateTimeFormatter.format(payment.paidAt) : "—"}</dd>
              <dt className="text-muted-foreground">Verified at</dt>
              <dd className="text-foreground">{payment.verifiedAt ? dateTimeFormatter.format(payment.verifiedAt) : "—"}</dd>
              {payment.failureReason ? (
                <>
                  <dt className="text-muted-foreground">Failure</dt>
                  <dd className="text-destructive">{payment.failureReason}</dd>
                </>
              ) : null}
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">Gateway response: {payment.gatewayResponse ?? "—"}</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-4 p-5">
            <h2 className="text-sm font-semibold text-foreground">Actions</h2>
            <PaymentAdminActions paymentId={payment.id} status={payment.status} refunds={payment.refunds.map((r) => ({ id: r.id, amountMinor: r.amountMinor, status: r.status, reason: r.reason }))} />
            <p className="text-xs text-muted-foreground">
              Reconciliation re-verifies with the provider (never the redirect). Refunds require a
              reason, hit the provider, and flip to PROCESSED only on provider confirmation.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
