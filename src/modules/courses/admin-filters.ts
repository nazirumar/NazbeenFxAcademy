import type { Prisma } from "@prisma/client";

export const COURSE_STATUSES = ["DRAFT", "IN_REVIEW", "PUBLISHED", "ARCHIVED"] as const;
export const COURSE_ACCESS = ["FREE", "PREMIUM"] as const;

export interface CourseAdminFilters {
  q?: string;
  status?: (typeof COURSE_STATUSES)[number];
  access?: (typeof COURSE_ACCESS)[number];
  categoryId?: string;
  page: number;
}

/** Parse and whitelist admin course list filters from URL search params. */
export function parseCourseAdminFilters(params: Record<string, string | string[] | undefined>): CourseAdminFilters {
  const rawQ = typeof params.q === "string" ? params.q.slice(0, 80) : undefined;
  const q = rawQ?.trim() || undefined;
  const status = COURSE_STATUSES.includes(params.status as (typeof COURSE_STATUSES)[number])
    ? (params.status as (typeof COURSE_STATUSES)[number])
    : undefined;
  const access = COURSE_ACCESS.includes(params.access as (typeof COURSE_ACCESS)[number])
    ? (params.access as (typeof COURSE_ACCESS)[number])
    : undefined;
  const rawCategory = typeof params.categoryId === "string" ? params.categoryId.trim() : "";
  const categoryId = /^[a-zA-Z0-9_-]{1,64}$/.test(rawCategory) ? rawCategory : undefined;
  const page = Math.max(1, Math.floor(Number(params.page ?? "1") || 1));
  return { q, status, access, categoryId, page };
}

/** Build a Prisma WHERE clause from whitelisted filters (never raw user input). */
export function courseAdminWhere(filters: {
  q?: string;
  status?: string;
  access?: string;
  categoryId?: string;
}): Prisma.CourseWhereInput {
  const status = COURSE_STATUSES.includes(filters.status as (typeof COURSE_STATUSES)[number])
    ? (filters.status as (typeof COURSE_STATUSES)[number])
    : undefined;
  const access = COURSE_ACCESS.includes(filters.access as (typeof COURSE_ACCESS)[number])
    ? (filters.access as (typeof COURSE_ACCESS)[number])
    : undefined;
  const categoryId = filters.categoryId && /^[a-zA-Z0-9_-]{1,64}$/.test(filters.categoryId)
    ? filters.categoryId
    : undefined;
  return {
    ...(filters.q
      ? {
          OR: [
            { title: { contains: filters.q, mode: "insensitive" as const } },
            { slug: { contains: filters.q, mode: "insensitive" as const } },
          ],
        }
      : {}),
    ...(status ? { status } : {}),
    ...(access ? { access } : {}),
    ...(categoryId ? { categoryId } : {}),
  };
}

/** Preserve active filters across admin pagination links. */
export function buildAdminCoursesQuery(filters: CourseAdminFilters, page: number): string {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.status) params.set("status", filters.status);
  if (filters.access) params.set("access", filters.access);
  if (filters.categoryId) params.set("categoryId", filters.categoryId);
  params.set("page", String(page));
  return `/admin/courses?${params.toString()}`;
}
