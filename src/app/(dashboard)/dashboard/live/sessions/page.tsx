import Link from "next/link";
import { Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { LiveSessionCard } from "@/components/live/live-session-card";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { listPublicSessions } from "@/modules/live/sessions";
import { db } from "@/lib/db";
import type { LiveSessionType } from "@prisma/client";

const TYPES: (LiveSessionType | "ALL")[] = ["ALL", "LIVE_CLASS", "WEBINAR", "WORKSHOP", "QA_SESSION", "MENTORSHIP", "STRATEGY_REVIEW", "COURSE_LIVE", "COMMUNITY_SESSION"];

interface SessionsPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

/** Session discovery — filters (type/category/search/past) + pagination. */
export default async function LiveSessionsPage({ searchParams }: SessionsPageProps) {
  await requireAuthenticatedUser("/dashboard/live/sessions");
  const query = await searchParams;
  const type = query.type && query.type !== "ALL" && TYPES.includes(query.type as LiveSessionType) ? (query.type as LiveSessionType) : undefined;
  const showPast = query.when === "past";
  const page = Number(query.page ?? "1") || 1;

  const [categories, filterOptions, result] = await Promise.all([
    db.liveSessionCategory.findMany({ orderBy: { sortOrder: "asc" } }),
    Promise.all([
      db.liveSessionInstructor.findMany({
        where: { session: { status: { in: ["PUBLISHED", "SCHEDULED", "LIVE", "COMPLETED", "POSTPONED"] } } },
        select: { user: { select: { id: true, name: true } } },
        distinct: ["userId"],
        take: 50,
      }),
      db.liveSession.findMany({
        where: { status: { in: ["PUBLISHED", "SCHEDULED", "LIVE", "COMPLETED"] }, courseId: { not: null } },
        select: { course: { select: { id: true, title: true } } },
        distinct: ["courseId"],
        take: 50,
      }),
    ]),
    listPublicSessions({
      ...(type ? { type } : {}),
      ...(query.category ? { categoryId: query.category } : {}),
      ...(query.instructor ? { instructorId: query.instructor } : {}),
      ...(query.course ? { courseId: query.course } : {}),
      ...(query.q ? { query: query.q } : {}),
      ...(showPast ? { status: "COMPLETED" as const, sort: "latest" as const } : {}),
      page,
    }),
  ]);
  const instructors = filterOptions[0].map((row) => ({ id: row.user.id, name: row.user.name }));
  const courses = filterOptions[1].map((row) => row.course).filter((course) => course !== null);

  const buildHref = (overrides: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    const merged = { type: query.type, category: query.category, instructor: query.instructor, course: query.course, q: query.q, when: query.when, page: query.page, ...overrides };
    for (const [key, value] of Object.entries(merged)) {
      if (value && value !== "ALL") params.set(key, value);
    }
    return `/dashboard/live/sessions${params.size > 0 ? `?${params.toString()}` : ""}`;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="All sessions"
        description="Every published live session — filter by type, category or search term. Past sessions link to their replays when available."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Live Learning", href: "/dashboard/live" }, { label: "All Sessions" }]}
      />

      <form action="/dashboard/live/sessions" method="get" className="flex flex-wrap items-center gap-2">
        <Input name="q" defaultValue={query.q ?? ""} placeholder="Search sessions…" className="max-w-xs" aria-label="Search sessions" />
        <select name="type" defaultValue={query.type ?? "ALL"} aria-label="Session type" className="rounded-md border border-border bg-background px-3 py-2 text-sm">
          {TYPES.map((item) => (
            <option key={item} value={item}>{item === "ALL" ? "All types" : item.replaceAll("_", " ").toLowerCase()}</option>
          ))}
        </select>
        <select name="category" defaultValue={query.category ?? ""} aria-label="Category" className="rounded-md border border-border bg-background px-3 py-2 text-sm">
          <option value="">All categories</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>{category.name}</option>
          ))}
        </select>
        <select name="when" defaultValue={query.when ?? "upcoming"} aria-label="Time window" className="rounded-md border border-border bg-background px-3 py-2 text-sm">
          <option value="upcoming">Upcoming</option>
          <option value="past">Past</option>
        </select>
        <select name="instructor" defaultValue={query.instructor ?? ""} aria-label="Instructor" className="rounded-md border border-border bg-background px-3 py-2 text-sm">
          <option value="">All instructors</option>
          {instructors.map((instructor) => (
            <option key={instructor.id} value={instructor.id}>{instructor.name ?? "Instructor"}</option>
          ))}
        </select>
        <select name="course" defaultValue={query.course ?? ""} aria-label="Course" className="rounded-md border border-border bg-background px-3 py-2 text-sm">
          <option value="">All courses</option>
          {courses.map((course) => (
            <option key={course.id} value={course.id}>{course.title}</option>
          ))}
        </select>
        <Button type="submit" size="sm" variant="secondary">Filter</Button>
      </form>

      {result.total === 0 ? (
        <EmptyState
          icon={Video}
          title={showPast ? "No past sessions yet" : "No sessions match these filters"}
          description={showPast ? "Completed sessions appear here after they finish. Nothing has run in this window yet." : "Try clearing the filters — new sessions appear as soon as instructors publish them."}
        />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {result.items.map((session) => (
            <LiveSessionCard key={session.id} session={session} timezone="UTC" />
          ))}
        </div>
      )}

      {result.pageCount > 1 ? (
        <nav aria-label="Pagination" className="flex items-center justify-center gap-2 text-sm">
          {result.page > 1 ? <Button asChild variant="outline" size="sm"><Link href={buildHref({ page: String(result.page - 1) })}>Previous</Link></Button> : null}
          <span className="text-muted-foreground">Page {result.page} of {result.pageCount}</span>
          {result.page < result.pageCount ? <Button asChild variant="outline" size="sm"><Link href={buildHref({ page: String(result.page + 1) })}>Next</Link></Button> : null}
        </nav>
      ) : null}
    </div>
  );
}
