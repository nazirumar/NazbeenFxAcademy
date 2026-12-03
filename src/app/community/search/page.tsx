import Link from "next/link";
import { SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { CommunityNav } from "@/components/community/community-nav";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { searchDiscussions } from "@/modules/community/search";
import { listActiveSpaces } from "@/modules/community/spaces";
import type { DiscussionType } from "@prisma/client";

interface SearchPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

const TYPES: (DiscussionType | "ALL")[] = ["ALL", "GENERAL", "QUESTION", "EDUCATIONAL_ANALYSIS", "STRATEGY_DISCUSSION"];

/** Community search — FTS over title+body; access filtered server-side. */
export default async function CommunitySearchPage({ searchParams }: SearchPageProps) {
  const user = await requireAuthenticatedUser("/community/search");
  const query = await searchParams;
  const spaces = await listActiveSpaces();

  const q = (query.q ?? "").slice(0, 200);
  const type = query.type && query.type !== "ALL" && TYPES.includes(query.type as DiscussionType)
    ? (query.type as DiscussionType)
    : undefined;
  const sort = query.sort === "popular" ? "popular" : "latest";
  const page = Number(query.page ?? "1") || 1;
  const results = await searchDiscussions(user, q, {
    ...(query.space ? { spaceSlug: query.space } : {}),
    ...(type ? { type } : {}),
    ...(query.tag ? { tag: query.tag } : {}),
    ...(query.unanswered === "1" ? { unanswered: true } : {}),
    sort,
    page,
  });

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8">
      <PageHeader
        title="Search the community"
        description="Full-text search across discussions you are allowed to read — private course discussions never surface for non-enrolled members."
        crumbs={[{ label: "Home", href: "/" }, { label: "Community", href: "/community" }, { label: "Search" }]}
      />
      <CommunityNav active="/community/search" />

      <form action="/community/search" method="get" className="flex flex-wrap gap-2">
        <Input name="q" defaultValue={q} placeholder="Search discussions…" className="max-w-md" aria-label="Search query" />
        <select name="space" defaultValue={query.space ?? ""} aria-label="Space filter" className="rounded-md border border-border bg-background px-3 text-sm">
          <option value="">All spaces</option>
          {spaces.map((space) => (
            <option key={space.id} value={space.slug}>{space.name}</option>
          ))}
        </select>
        <select name="type" defaultValue={query.type ?? "ALL"} aria-label="Type filter" className="rounded-md border border-border bg-background px-3 text-sm">
          {TYPES.map((item) => (
            <option key={item} value={item}>{item === "ALL" ? "All types" : item.replaceAll("_", " ").toLowerCase()}</option>
          ))}
        </select>
        <select name="sort" defaultValue={sort} aria-label="Sort" className="rounded-md border border-border bg-background px-3 text-sm">
          <option value="latest">Latest</option>
          <option value="popular">Popular</option>
        </select>
        <label className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
          <input type="checkbox" name="unanswered" value="1" defaultChecked={query.unanswered === "1"} className="size-4" /> Unanswered
        </label>
        <Button type="submit" size="sm" variant="secondary">Search</Button>
      </form>

      {q.length > 0 ? (
        <p className="text-sm text-muted-foreground">
          {results.total} result(s) — {results.mode === "fulltext" ? "full-text match" : "title match"} for “{q}”
          {results.total === 0 ? ". Try fewer or different words." : ""}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">Enter a search term above, or browse the spaces.</p>
      )}

      {results.hits.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No matching discussions"
          description="Nothing matched your filters. Search only covers discussions you are authorized to read."
        />
      ) : (
        <ul className="space-y-3">
          {results.hits.map((hit) => (
            <li key={hit.id} className="rounded-xl border border-border bg-surface p-4">
              <div className="text-xs text-muted-foreground">
                {hit.spaceName} · {hit.type.replaceAll("_", " ").toLowerCase()} · {hit.replyCount} reply(s) · {hit.reactionCount} reaction(s)
              </div>
              <h2 className="mt-1 text-base font-semibold">
                <Link href={`/community/discussions/${hit.id}`} className="hover:text-primary hover:underline">{hit.title}</Link>
              </h2>
              <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{hit.snippet}…</p>
            </li>
          ))}
        </ul>
      )}

      {results.pageCount > 1 ? (
        <nav aria-label="Pagination" className="flex items-center justify-center gap-2 text-sm">
          {results.page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/community/search?${new URLSearchParams({ q, ...(type ? { type } : {}), ...(query.space ? { space: query.space } : {}), sort, page: String(results.page - 1) }).toString()}`}>Previous</Link>
            </Button>
          ) : null}
          <span className="text-muted-foreground">Page {results.page} of {results.pageCount}</span>
          {results.page < results.pageCount ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/community/search?${new URLSearchParams({ q, ...(type ? { type } : {}), ...(query.space ? { space: query.space } : {}), sort, page: String(results.page + 1) }).toString()}`}>Next</Link>
            </Button>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
