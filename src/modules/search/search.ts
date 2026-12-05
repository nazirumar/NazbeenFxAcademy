import "server-only";
import { db } from "@/lib/db";
import { searchDiscussions } from "@/modules/community/search";
import type { SessionUser } from "@/types/auth";

/**
 * Cross-academy search for the dashboard header.
 *
 * Covers published courses and lessons, published learning paths, the viewer's
 * own journal trades, and community discussions (through the access-filtered
 * community search). Results are intentionally capped per group — this is a
 * quick jump, not an exhaustive archive search.
 */

export interface CourseHit {
  slug: string;
  title: string;
  description: string;
  access: string;
}

export interface LessonHit {
  courseSlug: string;
  courseTitle: string;
  slug: string;
  title: string;
}

export interface PathHit {
  slug: string;
  title: string;
  description: string;
}

export interface TradeHit {
  id: string;
  symbol: string;
  direction: string;
  status: string;
  openAt: Date;
  netPnlMinor: string | null;
  currency: string;
}

export interface DiscussionHit {
  id: string;
  title: string;
  snippet: string;
  spaceName: string;
  spaceSlug: string;
}

export interface SearchResults {
  query: string;
  courses: CourseHit[];
  lessons: LessonHit[];
  paths: PathHit[];
  trades: TradeHit[];
  discussions: DiscussionHit[];
  total: number;
  error: boolean;
}

export const MIN_QUERY_LENGTH = 2;

export function emptyResults(query = ""): SearchResults {
  return {
    query,
    courses: [],
    lessons: [],
    paths: [],
    trades: [],
    discussions: [],
    total: 0,
    error: false,
  };
}

export async function searchAcademy(
  viewer: SessionUser,
  rawQuery: string,
): Promise<SearchResults> {
  const query = rawQuery.trim().slice(0, 120);
  if (query.length < MIN_QUERY_LENGTH) return emptyResults(query);

  const contains = { contains: query, mode: "insensitive" as const } as const;

  try {
    const [courses, lessons, paths, trades, discussions] = await Promise.all([
      db.course.findMany({
        where: {
          status: "PUBLISHED",
          OR: [{ title: contains }, { shortDescription: contains }, { fullDescription: contains }],
        },
        select: { slug: true, title: true, shortDescription: true, access: true },
        orderBy: { title: "asc" },
        take: 8,
      }),
      db.lesson.findMany({
        where: {
          status: "PUBLISHED",
          title: contains,
          course: { status: "PUBLISHED" },
        },
        select: {
          slug: true,
          title: true,
          course: { select: { slug: true, title: true } },
        },
        orderBy: { title: "asc" },
        take: 8,
      }),
      db.learningPath.findMany({
        where: {
          published: true,
          OR: [{ title: contains }, { description: contains }],
        },
        select: { slug: true, title: true, description: true },
        orderBy: { order: "asc" },
        take: 6,
      }),
      db.journalTrade.findMany({
        where: {
          userId: viewer.id,
          OR: [
            { symbol: contains },
            { entryReasoning: contains },
            { exitReasoning: contains },
            { lessonsLearned: contains },
            { managementNotes: contains },
          ],
        },
        select: {
          id: true,
          symbol: true,
          direction: true,
          status: true,
          openAt: true,
          netPnlMinor: true,
          accountCurrency: true,
        },
        orderBy: { openAt: "desc" },
        take: 8,
      }),
      searchDiscussions(viewer, query),
    ]);

    const discussionHits = discussions.hits.slice(0, 6).map((hit) => ({
      id: hit.id,
      title: hit.title,
      snippet: hit.snippet,
      spaceName: hit.spaceName,
      spaceSlug: hit.spaceSlug,
    }));

    const total =
      courses.length + lessons.length + paths.length + trades.length + discussionHits.length;

    return {
      query,
      courses: courses.map((course) => ({
        slug: course.slug,
        title: course.title,
        description: course.shortDescription,
        access: course.access,
      })),
      lessons: lessons.map((lesson) => ({
        courseSlug: lesson.course.slug,
        courseTitle: lesson.course.title,
        slug: lesson.slug,
        title: lesson.title,
      })),
      paths,
      trades: trades.map((trade) => ({
        id: trade.id,
        symbol: trade.symbol,
        direction: trade.direction,
        status: trade.status,
        openAt: trade.openAt,
        netPnlMinor: trade.netPnlMinor === null ? null : trade.netPnlMinor.toString(),
        currency: trade.accountCurrency,
      })),
      discussions: discussionHits,
      total,
      error: false,
    };
  } catch {
    // Never lie: a search failure is reported as an error state, not "no results".
    return { ...emptyResults(query), error: true };
  }
}
