import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { AgreementStatusControls } from "@/components/instructors/admin-controls";
import { requireMinimumRole } from "@/lib/authorization";
import { listAgreements } from "@/modules/instructors/compensation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";

export const metadata = { title: "Compensation agreements — Admin" };

function money(minor: number, currency: string): string {
  return `${(minor / 100).toFixed(2)} ${currency}`;
}

export default async function AdminAgreementsPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/mentorship/agreements");
  const [result, instructors] = await Promise.all([
    listAgreements(admin),
    db.user.findMany({ where: { role: { in: ["INSTRUCTOR", "MENTOR", "MODERATOR", "ADMIN"] } }, select: { id: true, email: true, name: true }, orderBy: { email: "asc" }, take: 100 }),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Compensation agreements"
        description="Configuration and calculation records only — payouts are NOT executed in this phase. Restricted to financial administrators; records derive only from verified payments (refunds and chargebacks are negative records)."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Mentorship", href: "/admin/mentorship" }, { label: "Agreements" }]}
      />
      <section aria-label="Create agreement" className="rounded-xl border border-border bg-surface p-4">
        <h2 className="mb-3 text-sm font-semibold">Create agreement</h2>
        <form className="grid gap-3 sm:grid-cols-2" action={async (formData: FormData) => {
          "use server";
          const { saveAgreementAction } = await import("@/modules/mentorship/admin-actions");
          const result = await saveAgreementAction(formData);
          if (!result.ok) throw new Error(result.error.message);
          revalidatePath("/admin/mentorship/agreements");
        }}>
          <div className="space-y-1"><Label htmlFor="a-instructor">Instructor</Label>
            <select id="a-instructor" name="instructorId" className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
              {instructors.map((instructor) => <option key={instructor.id} value={instructor.id}>{instructor.name ?? instructor.email}</option>)}
            </select>
          </div>
          <div className="space-y-1"><Label htmlFor="a-type">Type</Label>
            <select id="a-type" name="type" className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
              {["FIXED_PER_COURSE", "FIXED_PER_SESSION", "FIXED_PER_PROGRAM", "REVENUE_SHARE", "CUSTOM"].map((type) => <option key={type} value={type}>{type.replaceAll("_", " ").toLowerCase()}</option>)}
            </select>
          </div>
          <div className="space-y-1"><Label htmlFor="a-amount">Fixed amount (minor units)</Label><Input id="a-amount" name="fixedAmountMinor" type="number" min={1} /></div>
          <div className="space-y-1"><Label htmlFor="a-percentage">Percentage (revenue share)</Label><Input id="a-percentage" name="percentage" type="number" min={1} max={100} /></div>
          <div className="space-y-1"><Label htmlFor="a-currency">Currency</Label><Input id="a-currency" name="currency" defaultValue="USD" className="font-mono" /></div>
          <div className="space-y-1"><Label htmlFor="a-from">Effective from</Label><Input id="a-from" name="effectiveFrom" type="date" required /></div>
          <div className="space-y-1"><Label htmlFor="a-to">Effective to</Label><Input id="a-to" name="effectiveTo" type="date" /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="a-notes">Notes (required for CUSTOM)</Label><Input id="a-notes" name="notes" /></div>
          <div className="sm:col-span-2"><Button type="submit" size="sm">Create agreement</Button></div>
        </form>
      </section>
      {result.ok && result.data.length > 0 ? (
        <ul className="space-y-2">
          {result.data.map((agreement) => (
            <li key={agreement.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
              <div>
                <span className="font-medium">{agreement.instructorName}</span>
                <span className="text-xs text-muted-foreground">
                  {" "}· {agreement.type.toLowerCase().replaceAll("_", " ")}
                  {agreement.fixedAmountMinor ? ` · ${money(agreement.fixedAmountMinor, agreement.currency)}` : ""}
                  {agreement.percentage ? ` · ${agreement.percentage}%` : ""}
                  {" "}· net {money(agreement.netMinor, agreement.currency)} ({agreement.recordCount} record(s))
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={agreement.status === "ACTIVE" ? "default" : "outline"} className="font-normal">{agreement.status.toLowerCase()}</Badge>
                <AgreementStatusControls agreementId={agreement.id} status={agreement.status} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No agreements configured.</p>
      )}
    </div>
  );
}
