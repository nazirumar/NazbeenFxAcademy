import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getAuditLogs } from "@/modules/admin/queries";

export const metadata = { title: "Audit logs — Nazbeen Academy Admin" };

/**
 * Audit trail of privileged and security-relevant actions: who did what, to
 * which account, and when. Read-only (ADMIN+); entries are append-only.
 */
export default async function AdminAuditLogsPage(props: PageProps<"/admin/audit-logs">) {
  const searchParams = await props.searchParams;
  const page = Math.max(1, Number(searchParams.page ?? "1") || 1);
  const pick = (key: string): string | undefined => {
    const value = searchParams[key];
    const normalized = typeof value === "string" ? value : undefined;
    return normalized ? normalized : undefined;
  };
  const filters = {
    action: pick("action"),
    actorEmail: pick("actor"),
    targetType: pick("resource"),
    outcome: pick("outcome"),
    from: pick("from"),
    to: pick("to"),
  };
  const result = await getAuditLogs(page, filters);
  const timeFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit logs"
        description={`${result.total} recorded event${result.total === 1 ? "" : "s"} — role/status changes, password resets, email changes and account deletions.`}
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Audit logs" }]}
      />

      <form className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-4" role="search">
        <div className="space-y-1">
          <label htmlFor="audit-action" className="text-xs text-muted-foreground">Action contains</label>
          <input id="audit-action" name="action" defaultValue={filters.action ?? ""} className="rounded-md border border-border bg-background px-3 py-2 font-mono text-xs" />
        </div>
        <div className="space-y-1">
          <label htmlFor="audit-actor" className="text-xs text-muted-foreground">Actor email contains</label>
          <input id="audit-actor" name="actor" defaultValue={filters.actorEmail ?? ""} className="rounded-md border border-border bg-background px-3 py-2 text-xs" />
        </div>
        <div className="space-y-1">
          <label htmlFor="audit-outcome" className="text-xs text-muted-foreground">Outcome</label>
          <select id="audit-outcome" name="outcome" defaultValue={filters.outcome ?? ""} className="rounded-md border border-border bg-background px-3 py-2 text-xs">
            <option value="">Any</option>
            {["SUCCESS", "FAILURE", "DENIED"].map((option) => <option key={option} value={option}>{option.toLowerCase()}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="audit-from" className="text-xs text-muted-foreground">From</label>
          <input id="audit-from" name="from" type="date" defaultValue={filters.from ?? ""} className="rounded-md border border-border bg-background px-3 py-2 text-xs" />
        </div>
        <div className="space-y-1">
          <label htmlFor="audit-to" className="text-xs text-muted-foreground">To</label>
          <input id="audit-to" name="to" type="date" defaultValue={filters.to ?? ""} className="rounded-md border border-border bg-background px-3 py-2 text-xs" />
        </div>
        <button type="submit" className="rounded-md border border-border bg-secondary px-3 py-2 text-xs">Filter</button>
        <Link href="/admin/audit-logs" className="px-2 py-2 text-xs text-muted-foreground hover:text-primary">Clear</Link>
      </form>

      {result.items.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          No audit events recorded yet.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Target</TableHead>
                <TableHead>Details</TableHead>
                <TableHead>Outcome / reason</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.items.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {timeFormatter.format(entry.createdAt)}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-foreground">{entry.action}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {entry.actorEmail ?? entry.actorId}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {entry.targetEmail ?? entry.targetId ?? "—"}
                  </TableCell>
                  <TableCell className="text-[11px]">
                    <span className={entry.outcome === "SUCCESS" ? "text-success" : "text-destructive"}>{entry.outcome.toLowerCase()}</span>
                    {entry.reason ? <span className="block max-w-56 truncate text-muted-foreground">{entry.reason}</span> : null}
                  </TableCell>
                  <TableCell className="max-w-72 truncate font-mono text-[11px] text-muted-foreground">
                    {entry.metadata ? JSON.stringify(entry.metadata) : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {result.totalPages > 1 ? (
        <nav className="flex items-center justify-between" aria-label="Pagination">
          {result.page > 1 ? (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/admin/audit-logs?page=${result.page - 1}`}>Previous</Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-xs text-muted-foreground">
            Page {result.page} of {result.totalPages}
          </span>
          {result.page < result.totalPages ? (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/admin/audit-logs?page=${result.page + 1}`}>Next</Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
