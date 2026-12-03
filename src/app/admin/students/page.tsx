import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getCurrentUser } from "@/lib/authorization";
import { hasPermission, ROLES, ROLE_LABELS } from "@/modules/auth/roles";
import { listStudents } from "@/modules/admin/service";

export const metadata = { title: "Students — Nazbeen Academy Admin" };

const STATUSES = ["ACTIVE", "PENDING", "SUSPENDED", "BANNED"] as const;

function statusBadgeClass(status: string): string {
  switch (status) {
    case "ACTIVE":
      return "bg-success/15 text-success ring-1 ring-success/30";
    case "PENDING":
      return "bg-warning/15 text-warning ring-1 ring-warning/30";
    case "SUSPENDED":
    case "BANNED":
      return "bg-destructive/15 text-destructive ring-1 ring-destructive/30";
    default:
      return "";
  }
}

/**
 * Student management list — search, role/status filters and pagination, all
 * driven by URL params and evaluated server-side. Listing requires
 * `students:manage` (MODERATOR+); the admin layout guard applies on top.
 */
export default async function AdminStudentsPage(props: PageProps<"/admin/students">) {
  const viewer = await getCurrentUser();
  const canManage = viewer ? hasPermission(viewer, "students:manage") : false;
  if (!canManage) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Students"
          crumbs={[{ label: "Admin", href: "/admin" }, { label: "Students" }]}
        />
        <p className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Your role does not include the <code className="font-mono text-xs">students:manage</code>{" "}
          permission, which this page requires.
        </p>
      </div>
    );
  }

  const searchParams = await props.searchParams;
  const q = typeof searchParams.q === "string" ? searchParams.q.slice(0, 100) : undefined;
  const roleParam = typeof searchParams.role === "string" ? searchParams.role : undefined;
  const role = ROLES.includes(roleParam as (typeof ROLES)[number]) ? (roleParam as (typeof ROLES)[number]) : undefined;
  const statusParam = typeof searchParams.status === "string" ? searchParams.status : undefined;
  const status = STATUSES.includes(statusParam as (typeof STATUSES)[number]) ? statusParam : undefined;
  const page = Math.max(1, Number(searchParams.page ?? "1") || 1);

  const result = await listStudents({ q, role, status, page });
  const timeFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

  function pageLink(target: number): string {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (role) params.set("role", role);
    if (status) params.set("status", status);
    params.set("page", String(target));
    return `/admin/students?${params.toString()}`;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Students"
        description={`${result.total} account${result.total === 1 ? "" : "s"} match the current filters. Management actions live on each account's page and are permission-checked, audited and notified.`}
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Students" }]}
      />

      <form className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4" role="search">
        <div className="min-w-48 flex-1">
          <label htmlFor="students-q" className="mb-1 block text-xs font-medium text-muted-foreground">
            Search name or email
          </label>
          <input
            id="students-q"
            name="q"
            defaultValue={q ?? ""}
            placeholder="e.g. demo or @nazbeen.example"
            className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm"
          />
        </div>
        <div>
          <label htmlFor="students-role" className="mb-1 block text-xs font-medium text-muted-foreground">
            Role
          </label>
          <select id="students-role" name="role" defaultValue={role ?? ""} className="h-9 rounded-md border border-border bg-background px-2 text-sm">
            <option value="">All roles</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="students-status" className="mb-1 block text-xs font-medium text-muted-foreground">
            Status
          </label>
          <select id="students-status" name="status" defaultValue={status ?? ""} className="h-9 rounded-md border border-border bg-background px-2 text-sm">
            <option value="">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" size="sm">
          Apply
        </Button>
      </form>

      {result.items.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          No accounts match these filters.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Verified</TableHead>
                <TableHead>Created</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.items.map((user) => (
                <TableRow key={user.id}>
                  <TableCell className="text-sm font-medium text-foreground">{user.name ?? "—"}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{user.email}</TableCell>
                  <TableCell>
                    <Badge variant="secondary">{ROLE_LABELS[user.role]}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary" className={statusBadgeClass(user.status)}>
                      {user.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {user.emailVerified ? "yes" : "no"}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{timeFormatter.format(user.createdAt)}</TableCell>
                  <TableCell>
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/admin/students/${user.id}`}>Manage</Link>
                    </Button>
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
              <Link href={pageLink(result.page - 1)}>Previous</Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-xs text-muted-foreground">
            Page {result.page} of {result.totalPages}
          </span>
          {result.page < result.totalPages ? (
            <Button variant="outline" size="sm" asChild>
              <Link href={pageLink(result.page + 1)}>Next</Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
