import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { hasPermission } from "@/modules/auth/roles";
import { listExportJobs } from "@/modules/admin/platform";
import { revalidatePath } from "next/cache";
import { createExportJobAction } from "@/modules/admin/actions";

export const metadata = { title: "Reports & exports — Admin" };

const KINDS = ["users", "enrollments", "payments", "refunds", "subscriptions", "mentorship", "audit", "moderation"];

export default async function AdminReportsPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/reports");
  const result = await listExportJobs(admin);
  const canExport = hasPermission(admin, "reports:export");
  const canExportAudit = hasPermission(admin, "audit:export");

  async function runExport(formData: FormData) {
    "use server";
    await createExportJobAction({
      kind: String(formData.get("kind") ?? ""),
      format: String(formData.get("format") ?? "CSV") as "CSV",
      from: String(formData.get("from") ?? "") || undefined,
      to: String(formData.get("to") ?? "") || undefined,
      status: String(formData.get("status") ?? "") || undefined,
    });
    revalidatePath("/admin/reports");
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & exports"
        description="CSV/JSON exports over authorized records. Sensitive fields are redacted (emails partially masked), CSV formula injection is neutralized, and every generation and download is audited. Audit exports require audit:export."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Reports" }]}
      />
      {canExport ? (
        <section aria-label="New export" className="rounded-xl border border-border bg-surface p-4">
          <h2 className="mb-3 text-sm font-semibold">Generate an export</h2>
          <form className="flex flex-wrap items-end gap-3" action={runExport}>
            <div className="space-y-1"><Label htmlFor="exp-kind">Report</Label>
              <select id="exp-kind" name="kind" className="rounded-md border border-border bg-background px-3 py-2 text-sm">
                {KINDS.filter((kind) => kind !== "audit" || canExportAudit).map((kind) => <option key={kind} value={kind}>{kind}</option>)}
              </select>
            </div>
            <div className="space-y-1"><Label htmlFor="exp-format">Format</Label>
              <select id="exp-format" name="format" className="rounded-md border border-border bg-background px-3 py-2 text-sm">
                <option value="CSV">CSV</option>
                <option value="JSON">JSON</option>
              </select>
            </div>
            <div className="space-y-1"><Label htmlFor="exp-from">From</Label><Input id="exp-from" name="from" type="date" /></div>
            <div className="space-y-1"><Label htmlFor="exp-to">To</Label><Input id="exp-to" name="to" type="date" /></div>
            <Button type="submit" size="sm">Generate</Button>
          </form>
        </section>
      ) : <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">reports:export permission required.</p>}
      <section aria-label="Export history">
        <h2 className="text-sm font-semibold">Export history</h2>
        {!result.ok ? <p className="mt-2 text-sm text-muted-foreground">{result.message}</p> : result.data.length === 0 ? (
          <p className="mt-2 rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No exports generated yet.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {result.data.map((job) => (
              <li key={job.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
                <div>
                  <span className="font-medium">{job.kind}</span>
                  <span className="text-xs text-muted-foreground"> · {job.format} · {job.rowCount ?? "?"} row(s) · by {job.requestedByEmail}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={job.status === "COMPLETED" ? "default" : job.status === "FAILED" ? "destructive" : "secondary"} className="font-normal">{job.status.toLowerCase()}</Badge>
                  {job.status === "COMPLETED" ? (
                    <a href={`/api/admin/exports/${job.id}`} className="text-xs text-primary underline">Download →</a>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
