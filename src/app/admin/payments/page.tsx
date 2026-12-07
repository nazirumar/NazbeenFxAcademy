import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";
import { formatMinor } from "@/modules/billing/money";

export const metadata = { title: "Payments — Nazbeen Academy Admin" };

const STATUS_STYLES: Record<string, string> = {
  SUCCESS: "bg-success/15 text-success ring-1 ring-success/30",
  PENDING: "bg-warning/15 text-warning ring-1 ring-warning/30",
  FAILED: "bg-destructive/15 text-destructive ring-1 ring-destructive/30",
  ABANDONED: "bg-muted text-muted-foreground",
  REFUNDED: "bg-muted text-muted-foreground",
  PARTIALLY_REFUNDED: "bg-warning/15 text-warning ring-1 ring-warning/30",
};

export default async function AdminPaymentsPage(props: PageProps<"/admin/payments">) {
  await requireMinimumRole("ADMIN", "/admin/payments");
  const searchParams = await props.searchParams;
  const status = typeof searchParams.status === "string" && ["PENDING", "SUCCESS", "FAILED", "ABANDONED", "REFUNDED", "PARTIALLY_REFUNDED"].includes(searchParams.status)
    ? searchParams.status
    : undefined;
  const page = Math.max(1, Number(searchParams.page ?? "1") || 1);
  const perPage = 20;

  const [payments, total] = await Promise.all([
    db.payment.findMany({
      where: status ? { status: status as "PENDING" } : undefined,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * perPage,
      take: perPage,
      select: {
        id: true, reference: true, status: true, amountMinor: true, currency: true,
        amountPaidMinor: true, createdAt: true, channel: true, refundedMinor: true,
        user: { select: { email: true, name: true } },
        plan: { select: { name: true } },
      },
    }),
    db.payment.count({ where: status ? { status: status as "PENDING" } : undefined }),
  ]);
  const dateTimeFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments"
        description={`${total} payment record${total === 1 ? "" : "s"}. Pending transactions are never counted as collected revenue.`}
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Payments" }]}
      />

      <form className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4" role="search">
        <div>
          <label htmlFor="payments-status" className="mb-1 block text-xs font-medium text-muted-foreground">Status</label>
          <select id="payments-status" name="status" defaultValue={status ?? ""} className="h-9 rounded-md border border-border bg-background px-2 text-sm">
            <option value="">All</option>
            {["PENDING", "SUCCESS", "FAILED", "ABANDONED", "REFUNDED", "PARTIALLY_REFUNDED"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <Button type="submit" size="sm">Apply</Button>
      </form>

      {payments.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">No payments match.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Student</th>
                <th className="px-4 py-3 font-medium">Plan</th>
                <th className="px-4 py-3 font-medium">Amount</th>
                <th className="px-4 py-3 font-medium">Reference</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {payments.map((payment) => (
                <tr key={payment.id} className="border-b border-border/60 last:border-b-0">
                  <td className="px-4 py-3 text-muted-foreground">{dateTimeFormatter.format(payment.createdAt)}</td>
                  <td className="px-4 py-3 text-foreground">{payment.user.name ?? payment.user.email}</td>
                  <td className="px-4 py-3 text-muted-foreground">{payment.plan?.name ?? "—"}</td>
                  <td className="px-4 py-3 tabular-nums text-foreground">{formatMinor(payment.amountPaidMinor ?? payment.amountMinor, payment.currency)}</td>
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{payment.reference}</td>
                  <td className="px-4 py-3"><Badge variant="secondary" className={STATUS_STYLES[payment.status] ?? ""}>{payment.status}</Badge></td>
                  <td className="px-4 py-3">
                    <Button variant="outline" size="sm" asChild><Link href={`/admin/payments/${payment.id}`}>Detail</Link></Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">Page {page} · {perPage} per page. Payment exports are generated with redaction and audit logging from Reports → Exports.</p>
    </div>
  );
}
