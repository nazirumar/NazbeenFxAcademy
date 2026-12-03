import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { requireMinimumRole } from "@/lib/authorization";
import { hasPermission } from "@/modules/auth/roles";
import { listStudents } from "@/modules/admin/service";

interface UsersPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

export const metadata = { title: "Users — Admin" };

/** /admin/users — Phase 14 user administration surface reusing the Phase 03
 * students service (search, status filter, pagination) plus a role filter. */
export default async function AdminUsersPage({ searchParams }: UsersPageProps) {
  const admin = await requireMinimumRole("ADMIN", "/admin/users");
  const query = await searchParams;
  const search = query.q ?? "";
  const status = ["ACTIVE", "PENDING", "SUSPENDED", "BANNED"].includes(query.status ?? "") ? query.status : undefined;
  const role = ["STUDENT", "MEMBER", "MENTOR", "INSTRUCTOR", "MODERATOR", "ADMIN", "SUPER_ADMIN"].includes(query.role ?? "") ? query.role : undefined;
  const page = Math.max(1, Number(query.page ?? "1") || 1);
  const { items: users, total, totalPages: pages } = await listStudents({ q: search, status, role: role as never, page });
  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        description={`${total} matching account(s). Status and role changes live on each user page and are permission-checked, audited, and rate-limited.`}
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Users" }]}
      />
      <form className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-4" role="search">
        <div className="space-y-1">
          <label htmlFor="user-search" className="text-xs text-muted-foreground">Search name or email</label>
          <Input id="user-search" name="q" defaultValue={search} className="w-64" />
        </div>
        <div className="space-y-1">
          <label htmlFor="user-status" className="text-xs text-muted-foreground">Status</label>
          <select id="user-status" name="status" defaultValue={status ?? ""} className="rounded-md border border-border bg-background px-3 py-2 text-sm">
            <option value="">Any</option>
            {["ACTIVE", "PENDING", "SUSPENDED", "BANNED"].map((option) => <option key={option} value={option}>{option.toLowerCase()}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="user-role" className="text-xs text-muted-foreground">Role</label>
          <select id="user-role" name="role" defaultValue={role ?? ""} className="rounded-md border border-border bg-background px-3 py-2 text-sm">
            <option value="">Any</option>
            {["STUDENT", "MEMBER", "MENTOR", "INSTRUCTOR", "MODERATOR", "ADMIN", "SUPER_ADMIN"].map((option) => <option key={option} value={option}>{option.toLowerCase()}</option>)}
          </select>
        </div>
        <Button type="submit" size="sm">Filter</Button>
      </form>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr><th className="p-3">User</th><th className="p-3">Role</th><th className="p-3">Status</th><th className="p-3">Registered</th><th className="p-3" /></tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id} className="border-t border-border">
                <td className="p-3">{user.email}</td>
                <td className="p-3"><Badge variant="secondary" className="font-normal">{user.role.toLowerCase()}</Badge></td>
                <td className="p-3">{user.status.toLowerCase()}</td>
                <td className="p-3 text-xs text-muted-foreground">{new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(user.createdAt)}</td>
                <td className="p-3 text-right"><a href={`/admin/users/${user.id}`} className="text-xs text-primary underline">Open →</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 ? (
        <nav aria-label="Pagination" className="flex flex-wrap gap-1.5 text-xs">
          {Array.from({ length: Math.min(pages, 10) }, (_, index) => index + 1).map((pageNumber) => (
            <a key={pageNumber} href={`/admin/users?page=${pageNumber}${search ? `&q=${encodeURIComponent(search)}` : ""}${status ? `&status=${status}` : ""}${role ? `&role=${role}` : ""}`} className={`rounded-md border border-border px-2.5 py-1.5 ${pageNumber === page ? "bg-primary/10 text-primary" : "bg-surface hover:text-primary"}`}>{pageNumber}</a>
          ))}
        </nav>
      ) : null}
      <p className="text-xs text-muted-foreground">Viewer permissions: students:manage {String(hasPermission(admin, "students:manage"))} · users:promote {String(hasPermission(admin, "users:promote"))} · users:suspend {String(hasPermission(admin, "users:suspend"))}</p>
    </div>
  );
}
