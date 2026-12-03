import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shared/page-header";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { deriveSessionState } from "@/modules/live/lifecycle";

interface InstructorSessionsPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

/** Instructor session list with filters (status/type/search) + pagination. */
export default async function InstructorSessionsPage({ searchParams }: InstructorSessionsPageProps) {
  const user = await requireAuthenticatedUser("/instructor/live/sessions");
  const query = await searchParams;
  const page = Math.max(1, Number(query.page ?? "1") || 1);
  const pageSize = 15;

  const where = {
    OR: [{ createdById: user.id }, { instructors: { some: { userId: user.id } } }],
    ...(query.status ? { status: query.status as "DRAFT" } : {}),
    ...(query.type ? { type: query.type as "LIVE_CLASS" } : {}),
    ...(query.q ? { title: { contains: query.q, mode: "insensitive" as const } } : {}),
  };
  const [total, sessions] = await Promise.all([
    db.liveSession.count({ where }),
    db.liveSession.findMany({
      where,
      include: { _count: { select: { registrations: { where: { status: { in: ["REGISTERED", "WAITLISTED", "ATTENDED", "ABSENT"] } } } } } },
      orderBy: { startsAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const now = new Date();

  return (
    <div className="space-y-6">
      <PageHeader
        title="My sessions"
        description="All sessions you created or instruct, newest first."
        crumbs={[{ label: "Instructor", href: "/instructor/live" }, { label: "Sessions" }]}
      />
      <form action="/instructor/live/sessions" method="get" className="flex flex-wrap items-center gap-2">
        <Input name="q" defaultValue={query.q ?? ""} placeholder="Search titles…" className="max-w-xs" aria-label="Search" />
        <select name="status" defaultValue={query.status ?? ""} aria-label="Status" className="rounded-md border border-border bg-background px-3 py-2 text-sm">
          <option value="">All statuses</option>
          {["DRAFT", "PUBLISHED", "SCHEDULED", "LIVE", "COMPLETED", "CANCELLED", "POSTPONED"].map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <Button type="submit" size="sm" variant="secondary">Filter</Button>
      </form>

      {total === 0 ? (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No sessions match. Create one from the workspace.</p>
      ) : (
        <ul className="space-y-2">
          {sessions.map((session) => (
            <li key={session.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
              <Link href={`/instructor/live/${session.id}`} className="font-medium hover:text-primary hover:underline">{session.title}</Link>
              <span className="text-xs text-muted-foreground">
                {session._count.registrations} registrant(s) · {session.status}
                {deriveSessionState(session, now).effective === "LIVE" ? " · LIVE" : ""}
              </span>
            </li>
          ))}
        </ul>
      )}

      {pageCount > 1 ? (
        <nav aria-label="Pagination" className="flex items-center justify-center gap-3 text-sm">
          {page > 1 ? <Link href={`/instructor/live/sessions?${new URLSearchParams({ ...(query.q ? { q: query.q } : {}), page: String(page - 1) }).toString()}`} className="underline">Previous</Link> : null}
          <span className="text-muted-foreground">Page {page} of {pageCount}</span>
          {page < pageCount ? <Link href={`/instructor/live/sessions?${new URLSearchParams({ ...(query.q ? { q: query.q } : {}), page: String(page + 1) }).toString()}`} className="underline">Next</Link> : null}
        </nav>
      ) : null}
    </div>
  );
}
