import Link from "next/link";
import {
  BookOpen,
  GraduationCap,
  MessagesSquare,
  NotebookPen,
  Route,
  Search,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { formatMinor } from "@/modules/billing/money";
import { MIN_QUERY_LENGTH, searchAcademy } from "@/modules/search/search";

export const metadata = { title: "Search — Nazbeen Academy" };

/**
 * Dashboard search. Query results come from published catalog content, the
 * viewer's own journal and access-filtered community threads. Nothing is
 * hard-coded and an empty query never pretends to have results.
 */
export default async function DashboardSearchPage(props: PageProps<"/dashboard/search">) {
  const user = await requireAuthenticatedUser("/dashboard/search");
  const searchParams = await props.searchParams;
  const query = typeof searchParams.q === "string" ? searchParams.q.slice(0, 120) : "";
  const results = query.trim().length >= MIN_QUERY_LENGTH
    ? await searchAcademy(user, query)
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Search the academy"
        description="Find published courses and lessons, learning paths, your own journal trades and community discussions."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Search" }]}
      />

      <Card>
        <CardContent className="p-4">
          <form method="get" role="search" className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor="academy-search" className="sr-only">
              Search query
            </label>
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                id="academy-search"
                name="q"
                type="search"
                defaultValue={query}
                autoFocus
                placeholder="Course, lesson, symbol, reasoning…"
                className="h-10 w-full rounded-lg border border-input bg-transparent pl-9 pr-3 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              />
            </div>
            <Button type="submit" className="sm:w-auto">
              Search
            </Button>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">
            At least {MIN_QUERY_LENGTH} characters. Searches are scoped to what your account can
            access — you will never see another member&apos;s private journal.
          </p>
        </CardContent>
      </Card>

      {results === null ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 p-10 text-center">
            <Search className="size-6 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium text-foreground">Start typing to search</p>
            <p className="max-w-md text-xs text-muted-foreground">
              Try a topic like “risk”, a course like “price action”, or a symbol you have journaled
              such as “EURUSD”.
            </p>
          </CardContent>
        </Card>
      ) : results.error ? (
        <Card>
          <CardContent className="p-8 text-center">
            <p className="text-sm font-medium text-foreground">Search is temporarily unavailable</p>
            <p className="mt-1 text-xs text-muted-foreground">
              The search query failed — this is not an empty result. Please try again in a moment.
            </p>
          </CardContent>
        </Card>
      ) : results.total === 0 ? (
        <Card>
          <CardContent className="p-8 text-center">
            <p className="text-sm font-medium text-foreground">
              No results for “{results.query}”
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Check the spelling, use a shorter term, or browse the course catalog.
            </p>
            <Button asChild variant="outline" size="sm" className="mt-4">
              <Link href="/academy">Browse courses</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          <p className="text-xs text-muted-foreground">
            {results.total} result{results.total === 1 ? "" : "s"} for “{results.query}”
          </p>

          {results.courses.length > 0 ? (
            <ResultGroup icon={GraduationCap} title="Courses">
              {results.courses.map((course) => (
                <ResultRow
                  key={course.slug}
                  href={`/academy/${course.slug}`}
                  title={course.title}
                  meta={course.access === "PAID" ? "Pro course" : "Free course"}
                  description={course.description}
                />
              ))}
            </ResultGroup>
          ) : null}

          {results.lessons.length > 0 ? (
            <ResultGroup icon={BookOpen} title="Lessons">
              {results.lessons.map((lesson) => (
                <ResultRow
                  key={`${lesson.courseSlug}/${lesson.slug}`}
                  href={`/learn/${lesson.courseSlug}/${lesson.slug}`}
                  title={lesson.title}
                  meta={lesson.courseTitle}
                />
              ))}
            </ResultGroup>
          ) : null}

          {results.paths.length > 0 ? (
            <ResultGroup icon={Route} title="Learning paths">
              {results.paths.map((path) => (
                <ResultRow
                  key={path.slug}
                  href="/dashboard/learning/roadmap"
                  title={path.title}
                  description={path.description}
                />
              ))}
            </ResultGroup>
          ) : null}

          {results.trades.length > 0 ? (
            <ResultGroup icon={NotebookPen} title="Your journal trades">
              {results.trades.map((trade) => (
                <ResultRow
                  key={trade.id}
                  href={`/dashboard/journal/trades/${trade.id}`}
                  title={`${trade.symbol} · ${trade.direction}`}
                  meta={`${trade.status} · ${trade.openAt.toLocaleDateString("en-GB")}`}
                  description={
                    trade.netPnlMinor !== null
                      ? `Net P&L ${formatMinor(Number(trade.netPnlMinor), trade.currency)}`
                      : undefined
                  }
                />
              ))}
            </ResultGroup>
          ) : null}

          {results.discussions.length > 0 ? (
            <ResultGroup icon={MessagesSquare} title="Community discussions">
              {results.discussions.map((discussion) => (
                <ResultRow
                  key={discussion.id}
                  href={`/community/discussions/${discussion.id}`}
                  title={discussion.title}
                  meta={discussion.spaceName}
                  description={discussion.snippet}
                />
              ))}
            </ResultGroup>
          ) : null}
        </div>
      )}
    </div>
  );
}

function ResultGroup({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Search;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title}>
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
        <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
        {title}
      </h2>
      <Card>
        <CardContent className="divide-y divide-border p-0">{children}</CardContent>
      </Card>
    </section>
  );
}

function ResultRow({
  href,
  title,
  meta,
  description,
}: {
  href: string;
  title: string;
  meta?: string;
  description?: string;
}) {
  return (
    <Link href={href} className="block px-4 py-3 transition-colors hover:bg-secondary/40">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-foreground">{title}</p>
        {meta ? (
          <Badge variant="secondary" className="shrink-0 font-normal">
            {meta}
          </Badge>
        ) : null}
      </div>
      {description ? (
        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{description}</p>
      ) : null}
    </Link>
  );
}
