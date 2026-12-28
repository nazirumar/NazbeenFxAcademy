import "server-only";
import { db } from "@/lib/db";

export interface MetricPoint { bucket: string; value: number }

/** UTC day buckets from `from` through `to`, inclusive. */
export function dayBuckets(from: Date, to: Date): string[] {
  const buckets: string[] = [];
  const cursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  const end = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()));
  while (cursor <= end) {
    buckets.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return buckets;
}

export function toMap(rows: Array<{ day: Date; value: bigint | number }>): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of rows) map.set(new Date(row.day).toISOString().slice(0, 10), Number(row.value));
  return map;
}

export function fillDailyPoints(from: Date, to: Date, map: Map<string, number>): MetricPoint[] {
  return dayBuckets(from, to).map((bucket) => ({ bucket, value: map.get(bucket) ?? 0 }));
}

const DAILY_SOURCES = {
  users: { table: "users", column: "createdAt", allowedExtra: ["status"] as const },
  course_enrollments: {
    table: "course_enrollments",
    column: "enrolledAt",
    allowedExtra: ["status", "courseId", "userId"] as const,
  },
  lessons: { table: "lessons", column: "createdAt", allowedExtra: ["courseId", "status"] as const },
} as const;

export type DailySource = keyof typeof DAILY_SOURCES;

/**
 * DB-side daily counts. Tables and columns come from a fixed allowlist; all
 * values are parameterized. Never loads raw rows into application memory.
 */
export async function dailyCounts(
  source: DailySource,
  from: Date,
  to: Date,
  extra: Record<string, string> = {},
): Promise<Map<string, number>> {
  const cfg = DAILY_SOURCES[source];
  const params: unknown[] = [from, to];
  const clauses: string[] = [`"${cfg.column}" >= $1`, `"${cfg.column}" <= $2`];
  for (const key of cfg.allowedExtra) {
    const value = extra[key];
    if (!value) continue;
    params.push(value);
    clauses.push(`"${key}" = $${params.length}`);
  }
  const rows = await db.$queryRawUnsafe<Array<{ day: Date; value: bigint | number }>>(
    `SELECT DATE_TRUNC('day', "${cfg.column}")::date AS day, COUNT(*)::bigint AS value
     FROM "${cfg.table}"
     WHERE ${clauses.join(" AND ")}
     GROUP BY 1 ORDER BY 1`,
    ...params,
  );
  return toMap(rows);
}

function activityUnion(startParam: string, endParam: string): string {
  return `
    SELECT "userId" AS user_id FROM "student_activities" WHERE "createdAt" >= ${startParam} AND "createdAt" <= ${endParam}
    UNION
    SELECT "userId" AS user_id FROM "study_sessions" WHERE "startedAt" >= ${startParam} AND "startedAt" <= ${endParam}
    UNION
    SELECT "userId" AS user_id FROM "lesson_progress" WHERE "lastViewedAt" >= ${startParam} AND "lastViewedAt" <= ${endParam}
  `;
}

/** Distinct users with at least one recorded learning event in the period. */
export async function countActiveLearners(from: Date, to: Date): Promise<number> {
  const rows = await db.$queryRawUnsafe<Array<{ count: bigint | number }>>(
    `SELECT COUNT(DISTINCT user_id)::bigint AS count FROM (${activityUnion("$1", "$2")}) t`,
    from,
    to,
  );
  return Number(rows[0]?.count ?? 0);
}

/** Distinct users active in BOTH consecutive periods (measurable retention indicator). */
export async function countRetainedLearners(
  previousFrom: Date,
  previousTo: Date,
  from: Date,
  to: Date,
): Promise<number> {
  const rows = await db.$queryRawUnsafe<Array<{ count: bigint | number }>>(
    `SELECT COUNT(*)::bigint AS count FROM (
       SELECT DISTINCT user_id FROM (${activityUnion("$1", "$2")}) prev
       INTERSECT
       SELECT DISTINCT user_id FROM (${activityUnion("$3", "$4")}) curr
     ) t`,
    previousFrom, previousTo, from, to,
  );
  return Number(rows[0]?.count ?? 0);
}
