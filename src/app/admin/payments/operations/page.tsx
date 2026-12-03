import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { hasPermission } from "@/modules/auth/roles";
import { db } from "@/lib/db";

interface PaymentOperationsPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

export const metadata = { title: "Payment operations — Admin" };

/** Operations view over the Phase 05 payment architecture — read-only
 * financial truth: search, reference lookup, status/currency filters, and a
 * timeline with related webhook events. No manual status overrides exist. */
export default async function AdminPaymentOperationsPage({ searchParams }: PaymentOperationsPageProps) {
  const admin = await requireMinimumRole("ADMIN", "/admin/payments/operations");
  if (!hasPermission(admin, "payments:operations")) {
    return <div className="p-8 text-sm text-muted-foreground">payments:operations permission required.</div>;
  }
  const query = await searchParams;
  const reference = query.reference?.trim();
  const status = ["PENDING", "SUCCESS", "FAILED", "ABANDONED", "REFUNDED", "PARTIALLY_REFUNDED"].includes(query.status ?? "") ? query.status : undefined;
  const currency = query.currency?.trim();
  const page = Math.max(1, Number(query.page ?? "1") || 1);

  if (reference) {
    const payment = await db.payment.findFirst({
      where: { reference },
      include: { user: { select: { email: true } }, plan: { select: { name: true } }, refunds: { select: { id: true, status: true, amountMinor: true, currency: true, createdAt: true } } },
    });
    if (payment) {
      const events = await db.webhookEvent.findMany({ where: { reference }, orderBy: { receivedAt: "desc" }, take: 10, select: { id: true, eventType: true, status: true, attempts: true, receivedAt: true, error: true } });
      return (
        <div className="space-y-6">
          <PageHeader
            title={`Transaction ${payment.reference}`}
            description="Provider-verified record only. Amounts come from the verified payment row; nothing on this page can change a payment state."
            crumbs={[{ label: "Admin", href: "/admin" }, { label: "Payments", href: "/admin/payments" }, { label: reference }]}
          />
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-surface p-3 text-sm"><p className="text-xs text-muted-foreground">Amount</p><p className="font-semibold tabular-nums">{(payment.amountMinor / 100).toFixed(2)} {payment.currency}</p></div>
            <div className="rounded-xl border border-border bg-surface p-3 text-sm"><p className="text-xs text-muted-foreground">Status</p><Badge variant={payment.status === "SUCCESS" ? "default" : payment.status === "PENDING" ? "secondary" : "destructive"} className="font-normal">{payment.status.toLowerCase()}</Badge></div>
            <div className="rounded-xl border border-border bg-surface p-3 text-sm"><p className="text-xs text-muted-foreground">Customer</p><p className="text-xs">{payment.user.email}</p></div>
            <div className="rounded-xl border border-border bg-surface p-3 text-sm"><p className="text-xs text-muted-foreground">Plan</p><p className="text-xs">{payment.plan?.name ?? "—"}</p></div>
          </div>
          <section className="rounded-xl border border-border bg-surface p-4">
            <h2 className="text-sm font-semibold">Payment timeline</h2>
            <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
              <li>Created {new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(payment.createdAt)}</li>
              {payment.refunds.map((refund) => <li key={refund.id}>Refund {refund.status.toLowerCase()} · {(refund.amountMinor / 100).toFixed(2)} {refund.currency} · {new Intl.DateTimeFormat("en", { dateStyle: "short" }).format(refund.createdAt)}</li>)}
            </ul>
          </section>
          <section className="rounded-xl border border-border bg-surface p-4">
            <h2 className="text-sm font-semibold">Related webhook events</h2>
            {events.length === 0 ? <p className="mt-1 text-xs text-muted-foreground">No webhook events correlate to this reference.</p> : (
              <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                {events.map((event) => <li key={event.id}>{event.eventType} · {event.status.toLowerCase()} · {event.attempts} attempt(s) · received {new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "short" }).format(event.receivedAt)}{event.error ? ` · ${event.error.slice(0, 80)}` : ""}</li>)}
              </ul>
            )}
          </section>
        </div>
      );
    }
  }

  const payments = await db.payment.findMany({
    where: { ...(status ? { status: status as never } : {}), ...(currency ? { currency } : {}) },
    include: { user: { select: { email: true } } },
    orderBy: { createdAt: "desc" },
    take: 25,
    skip: (page - 1) * 25,
  });
  const total = await db.payment.count({ where: { ...(status ? { status: status as never } : {}), ...(currency ? { currency } : {}) } });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payment operations"
        description="Search and inspect transactions with provider-verification truth. Manual status overrides do not exist by design — state changes flow exclusively from verified Paystack webhooks."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Payments", href: "/admin/payments" }, { label: "Operations" }]}
      />
      <form className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-4" role="search">
        <div className="space-y-1">
          <label htmlFor="pay-ref" className="text-xs text-muted-foreground">Reference lookup</label>
          <input id="pay-ref" name="reference" defaultValue={reference ?? ""} placeholder="PS-…" className="rounded-md border border-border bg-background px-3 py-2 font-mono text-sm" />
        </div>
        <div className="space-y-1">
          <label htmlFor="pay-status" className="text-xs text-muted-foreground">Status</label>
          <select id="pay-status" name="status" defaultValue={status ?? ""} className="rounded-md border border-border bg-background px-3 py-2 text-sm">
            <option value="">Any</option>
            {["PENDING", "SUCCESS", "FAILED", "ABANDONED", "REFUNDED", "PARTIALLY_REFUNDED"].map((option) => <option key={option} value={option}>{option.toLowerCase().replaceAll("_", " ")}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="pay-currency" className="text-xs text-muted-foreground">Currency</label>
          <input id="pay-currency" name="currency" defaultValue={currency ?? ""} placeholder="USD / NGN" className="w-24 rounded-md border border-border bg-background px-3 py-2 text-sm" />
        </div>
        <button type="submit" className="rounded-md border border-border bg-secondary px-3 py-2 text-sm">Search</button>
        <Link href="/admin/payments/operations" className="px-2 py-2 text-xs text-muted-foreground hover:text-primary">Clear</Link>
      </form>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr><th className="p-3">Reference</th><th className="p-3">Amount</th><th className="p-3">Status</th><th className="p-3">Customer</th><th className="p-3">Created</th></tr>
          </thead>
          <tbody>
            {payments.map((payment) => (
              <tr key={payment.id} className="border-t border-border">
                <td className="p-3 font-mono text-xs"><Link href={`/admin/payments/operations?reference=${encodeURIComponent(payment.reference)}`} className="text-primary underline">{payment.reference}</Link></td>
                <td className="p-3 tabular-nums">{(payment.amountMinor / 100).toFixed(2)} {payment.currency}</td>
                <td className="p-3"><Badge variant={payment.status === "SUCCESS" ? "default" : payment.status === "PENDING" ? "secondary" : "destructive"} className="font-normal">{payment.status.toLowerCase().replaceAll("_", " ")}</Badge></td>
                <td className="p-3 text-xs">{payment.user.email}</td>
                <td className="p-3 text-xs text-muted-foreground">{new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "short" }).format(payment.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{total} matching transaction(s) · page {page} of {Math.max(1, Math.ceil(total / 25))}</p>
    </div>
  );
}
