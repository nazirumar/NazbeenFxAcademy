import { afterAll, describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { config } from "dotenv";

/**
 * Shared rate limiter against the REAL database.
 *
 * The point of Phase 18 is that limits survive across instances: concurrent
 * requests must not be able to exceed the limit by racing separate processes.
 * These tests set the postgres driver explicitly and prove the counter is
 * atomic by firing concurrent calls, then checking the persisted row.
 *
 * Uses DATABASE_URL from .env (test setup supplies a dummy localhost URL, so
 * the real value is read here). Rows are namespaced per run and deleted.
 */

config();
const realDatabaseUrl = process.env.DATABASE_URL?.includes("@localhost:5432/test")
  ? readFileSync(".env", "utf8").match(/^DATABASE_URL="([^"]+)"/m)?.[1]
  : process.env.DATABASE_URL;
process.env.DATABASE_URL = realDatabaseUrl;
process.env.RATE_LIMIT_DRIVER = "postgres";

const { PrismaClient } = await import("@prisma/client");
const db = new PrismaClient();
const { rateLimit } = await import("@/lib/rate-limit");

const prefix = `ratelimit-db-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

afterAll(async () => {
  await db.rateLimitBucket.deleteMany({ where: { key: { startsWith: prefix } } });
  await db.$disconnect();
  delete process.env.RATE_LIMIT_DRIVER;
});

describe("postgres driver", () => {
  test("enforces the limit atomically under concurrent calls", async () => {
    const key = `${prefix}:concurrent`;
    const opts = { limit: 10, windowMs: 60_000 };

    const results = await Promise.all(
      Array.from({ length: 30 }, () => rateLimit(key, opts)),
    );

    expect(results.filter((result) => result.allowed)).toHaveLength(10);
    expect(results.filter((result) => !result.allowed)).toHaveLength(20);
    expect(results.every((result) => !result.allowed || result.retryAfterSeconds === 0)).toBe(true);

    const rows = await db.rateLimitBucket.findMany({ where: { key } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.count).toBe(30);
  }, 60_000);

  test("keeps separate keys and windows independent", async () => {
    const first = `${prefix}:first`;
    const second = `${prefix}:second`;
    const opts = { limit: 2, windowMs: 60_000 };

    expect((await rateLimit(first, opts)).allowed).toBe(true);
    expect((await rateLimit(first, opts)).allowed).toBe(true);
    expect((await rateLimit(first, opts)).allowed).toBe(false);
    expect((await rateLimit(second, opts)).allowed).toBe(true);
  }, 60_000);

  test("reports a retry-after inside the window", async () => {
    const key = `${prefix}:retry`;
    const opts = { limit: 1, windowMs: 45_000 };
    await rateLimit(key, opts);
    const blocked = await rateLimit(key, opts);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(45);
  }, 60_000);
});
