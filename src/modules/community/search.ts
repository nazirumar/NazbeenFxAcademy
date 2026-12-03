import "server-only";
import { db } from "@/lib/db";
import { hiddenUserIds, userCanModerate } from "@/modules/community/access";
import { accessibleCourseIdsFor } from "@/modules/community/threads";
import type { SessionUser } from "@/types/auth";
import type { DiscussionType, Prisma } from "@prisma/client";

/**
 * Community search (Phase 10) — the Phase 09 two-phase architecture:
 *   1. Candidate ids via Prisma with ALL access filters baked in (ACTIVE
 *      spaces, course enrollment via accessibleCourseIds, blocked authors
 *      excluded, VISIBLE threads only, structural filters).
 *   2. Raw PostgreSQL full-text ranking over the candidate set ONLY —
 *      parameters are bound by Prisma, nothing user-supplied is interpolated.
 *   3. Full rows fetched with Prisma (typed includes) by id.
 * Short queries (<3 chars) fall back to a title substring search so "Pip"
 * still finds "Pips and lot sizes". No removed or unauthorized thread can
 * ever surface regardless of the query.
 */

export const SEARCH_PAGE_SIZE = 15;

export interface SearchFilter {
  spaceSlug?: string;
  type?: DiscussionType;
  tag?: string;
  authorId?: string;
  unanswered?: boolean;
  sort?: "latest" | "popular";
  page?: number;
}

export interface SearchHit {
  id: string;
  title: string;
  snippet: string;
  createdAt: Date;
  replyCount: number;
  reactionCount: number;
  spaceName: string;
  spaceSlug: string;
  authorName: string | null;
  type: string;
}

export interface SearchOutcome {
  hits: SearchHit[];
  total: number;
  page: number;
  pageCount: number;
  mode: "fulltext" | "fallback";
}

export async function searchDiscussions(
  viewer: SessionUser,
  query: string,
  filter: SearchFilter = {},
): Promise<SearchOutcome> {
  const cleaned = query.trim().slice(0, 200);
  const moderator = userCanModerate(viewer);
  const hidden = await hiddenUserIds(viewer.id);
  const accessibleCourseIds = await accessibleCourseIdsFor(viewer);

  const spaces = await db.communitySpace.findMany({
    where: { status: "ACTIVE", ...(filter.spaceSlug ? { slug: filter.spaceSlug } : {}) },
    select: { id: true, kind: true, courseId: true },
  });
  const readableSpaceIds = spaces
    .filter((space) => moderator || space.kind === "GENERAL" || !space.courseId || accessibleCourseIds.includes(space.courseId))
    .map((space) => space.id);

  const candidateWhere: Prisma.DiscussionThreadWhereInput = {
    spaceId: { in: readableSpaceIds },
    status: "VISIBLE",
    OR: [{ courseId: null }, { courseId: { in: accessibleCourseIds } }],
    ...(hidden.length > 0 ? { authorId: { notIn: hidden } } : {}),
    ...(filter.type ? { type: filter.type } : {}),
    ...(filter.tag ? { tags: { has: filter.tag } } : {}),
    ...(filter.authorId ? { authorId: filter.authorId } : {}),
    ...(filter.unanswered ? { replyCount: 0, type: "QUESTION" } : {}),
  };

  const page = Math.max(1, filter.page ?? 1);
  const offset = (page - 1) * SEARCH_PAGE_SIZE;

  if (cleaned.length >= 3 && readableSpaceIds.length > 0) {
    const candidates = await db.discussionThread.findMany({
      where: candidateWhere,
      select: { id: true },
      take: 2000,
    });
    if (candidates.length > 0) {
      const ids = candidates.map((candidate) => candidate.id);
      const scored = await db.$queryRaw<{ id: string; rank: number }[]>`
        SELECT t."id",
               ts_rank(to_tsvector('english', t."title" || ' ' || t."bodyPlain"),
                       websearch_to_tsquery('english', ${cleaned})) AS rank
        FROM "discussion_threads" t
        WHERE t."id" = ANY(${ids})
          AND to_tsvector('english', t."title" || ' ' || t."bodyPlain")
              @@ websearch_to_tsquery('english', ${cleaned})
        ORDER BY rank DESC
      `;
      if (scored.length > 0) {
        const total = scored.length;
        const pageIds = scored.slice(offset, offset + SEARCH_PAGE_SIZE).map((row) => row.id);
        const threads = await db.discussionThread.findMany({
          where: { id: { in: pageIds } },
          include: {
            space: { select: { name: true, slug: true } },
            author: { select: { profile: { select: { displayName: true } } } },
          },
        });
        const byId = new Map(threads.map((thread) => [thread.id, thread]));
        const hits = pageIds
          .map((id) => byId.get(id))
          .filter((thread): thread is NonNullable<typeof thread> => Boolean(thread))
          .map((thread) => ({
            id: thread.id,
            title: thread.title,
            snippet: snippet(thread.bodyPlain, cleaned),
            createdAt: thread.createdAt,
            replyCount: thread.replyCount,
            reactionCount: thread.reactionCount,
            spaceName: thread.space.name,
            spaceSlug: thread.space.slug,
            authorName: thread.author.profile?.displayName ?? null,
            type: thread.type,
          }));
        if (filter.sort === "popular") {
          hits.sort((a, b) => b.reactionCount - a.reactionCount || b.replyCount - a.replyCount);
        }
        return {
          hits,
          total,
          page,
          pageCount: Math.max(1, Math.ceil(total / SEARCH_PAGE_SIZE)),
          mode: "fulltext",
        };
      }
    }
  }

  // Fallback path: title substring match (also used for very short queries).
  const where: Prisma.DiscussionThreadWhereInput = {
    ...candidateWhere,
    ...(cleaned.length > 0 ? { title: { contains: cleaned, mode: "insensitive" } } : {}),
  };
  const total = await db.discussionThread.count({ where });
  const threads = await db.discussionThread.findMany({
    where,
    include: {
      space: { select: { name: true, slug: true } },
      author: { select: { profile: { select: { displayName: true } } } },
    },
    orderBy: filter.sort === "popular"
      ? [{ reactionCount: "desc" }, { replyCount: "desc" }]
      : [{ lastPostAt: "desc" }, { createdAt: "desc" }],
    skip: offset,
    take: SEARCH_PAGE_SIZE,
  });
  return {
    hits: threads.map((thread) => ({
      id: thread.id,
      title: thread.title,
      snippet: thread.bodyPlain.slice(0, 180),
      createdAt: thread.createdAt,
      replyCount: thread.replyCount,
      reactionCount: thread.reactionCount,
      spaceName: thread.space.name,
      spaceSlug: thread.space.slug,
      authorName: thread.author.profile?.displayName ?? null,
      type: thread.type,
    })),
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / SEARCH_PAGE_SIZE)),
    mode: "fallback",
  };
}

function snippet(bodyPlain: string, query: string): string {
  const firstWord = query.toLowerCase().split(/\s+/)[0] ?? "";
  const idx = bodyPlain.toLowerCase().indexOf(firstWord);
  if (idx < 0) return bodyPlain.slice(0, 180);
  const start = Math.max(0, idx - 60);
  return (start > 0 ? "…" : "") + bodyPlain.slice(start, start + 180);
}
