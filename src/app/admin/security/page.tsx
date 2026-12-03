import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { SecurityEventControls } from "@/components/admin/admin-controls";
import { requireMinimumRole } from "@/lib/authorization";
import { hasPermission } from "@/modules/auth/roles";
import { listSecurityEvents, SECURITY_KINDS } from "@/modules/admin/observability";

interface SecurityPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

export const metadata = { title: "Security — Admin" };

export default async function AdminSecurityPage({ searchParams }: SecurityPageProps) {
  const admin = await requireMinimumRole("ADMIN", "/admin/security");
  if (!hasPermission(admin, "security:view")) {
    return <div className="p-8 text-sm text-muted-foreground">security:view permission required.</div>;
  }
  const query = await searchParams;
  const kind = (query.kind ?? "") || undefined;
  const email = (query.email ?? "") || undefined;
  const unreviewedOnly = query.unreviewed === "1";
  const page = Math.max(1, Number(query.page ?? "1") || 1);
  const result = await listSecurityEvents(admin, { kind, userEmail: email, unreviewedOnly, page });
  if (!result.ok) return <div className="p-8 text-sm text-muted-foreground">{result.message}</div>;
  const { rows, total, pages } = result.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Security monitoring"
        description="Authentication and security events recorded by the platform (login failures, resets, role-change alerts, rate limits). Not an intrusion-detection system — a review ledger over real events with safe metadata only."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Security" }]}
      />
      <form className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-4" role="search">
        <div className="space-y-1">
          <label htmlFor="sec-kind" className="text-xs text-muted-foreground">Event kind</label>
          <select id="sec-kind" name="kind" defaultValue={kind ?? ""} className="rounded-md border border-border bg-background px-3 py-2 text-sm">
            <option value="">Any</option>
            {SECURITY_KINDS.map((option) => <option key={option} value={option}>{option.replaceAll("_", " ").toLowerCase()}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="sec-email" className="text-xs text-muted-foreground">User email contains</label>
          <input id="sec-email" name="email" defaultValue={email ?? ""} className="rounded-md border border-border bg-background px-3 py-2 text-sm" />
        </div>
        <label className="inline-flex items-center gap-2 text-xs">
          <input type="checkbox" name="unreviewed" value="1" defaultChecked={unreviewedOnly} className="size-3.5" /> Unreviewed only
        </label>
        <button type="submit" className="rounded-md border border-border bg-secondary px-3 py-2 text-sm">Filter</button>
      </form>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No security events recorded for this filter.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => (
            <li key={row.id} className="rounded-xl border border-border bg-surface p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs">{row.kind}</span>
                    <Badge variant={row.severity === "HIGH" ? "destructive" : row.severity === "WARNING" ? "secondary" : "outline"} className="font-normal">{row.severity.toLowerCase()}</Badge>
                    {!row.reviewed ? <Badge className="font-normal">unreviewed</Badge> : null}
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {row.userEmail ?? "—"} · {new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "short" }).format(row.createdAt)}
                    {row.detail ? ` · ${row.detail}` : ""}
                  </p>
                  {row.notes ? <p className="mt-1 text-xs text-muted-foreground">Notes: {row.notes}</p> : null}
                </div>
                <SecurityEventControls eventId={row.id} reviewed={row.reviewed} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 ? (
        <nav aria-label="Pagination" className="flex flex-wrap gap-1.5 text-xs">
          {Array.from({ length: Math.min(pages, 10) }, (_, index) => index + 1).map((pageNumber) => (
            <a key={pageNumber} href={`/admin/security?page=${pageNumber}${kind ? `&kind=${kind}` : ""}${email ? `&email=${encodeURIComponent(email)}` : ""}${unreviewedOnly ? "&unreviewed=1" : ""}`} className={`rounded-md border border-border px-2.5 py-1.5 ${pageNumber === page ? "bg-primary/10 text-primary" : "bg-surface hover:text-primary"}`}>{pageNumber}</a>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
