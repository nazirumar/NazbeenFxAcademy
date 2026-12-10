import { afterEach, describe, expect, it, vi } from "vitest";
import { rateLimit, resetRateLimits, resolveRateLimitDriver } from "@/lib/rate-limit";

afterEach(() => {
  resetRateLimits();
  vi.useRealTimers();
  delete process.env.RATE_LIMIT_DRIVER;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
});

describe("rateLimit", () => {
  it("allows events up to the limit", async () => {
    const key = "login:1.2.3.4";
    const opts = { limit: 3, windowMs: 60_000 };
    expect((await rateLimit(key, opts)).allowed).toBe(true);
    expect((await rateLimit(key, opts)).allowed).toBe(true);
    expect((await rateLimit(key, opts)).allowed).toBe(true);
    expect((await rateLimit(key, opts)).remaining).toBe(0);
  });

  it("blocks events beyond the limit and reports retry-after", async () => {
    const key = "register:1.2.3.4";
    const opts = { limit: 2, windowMs: 60_000 };
    await rateLimit(key, opts);
    await rateLimit(key, opts);
    const blocked = await rateLimit(key, opts);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it("tracks different keys independently", async () => {
    const opts = { limit: 1, windowMs: 60_000 };
    expect((await rateLimit("login:1.1.1.1", opts)).allowed).toBe(true);
    expect((await rateLimit("login:1.1.1.1", opts)).allowed).toBe(false);
    expect((await rateLimit("login:2.2.2.2", opts)).allowed).toBe(true);
    expect((await rateLimit("register:1.1.1.1", opts)).allowed).toBe(true);
  });

  it("resets after the window elapses", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const key = "login:reset-test";
    const opts = { limit: 1, windowMs: 30_000 };
    expect((await rateLimit(key, opts)).allowed).toBe(true);
    expect((await rateLimit(key, opts)).allowed).toBe(false);

    vi.advanceTimersByTime(31_000);
    const result = await rateLimit(key, opts);
    expect(result.allowed).toBe(true);
  });
});

describe("driver selection", () => {
  it("stays in-memory in tests and development", () => {
    expect(process.env.NODE_ENV).toBe("test");
    expect(resolveRateLimitDriver()).toBe("memory");
  });

  it("honours an explicit driver", () => {
    process.env.RATE_LIMIT_DRIVER = "postgres";
    expect(resolveRateLimitDriver()).toBe("postgres");
    process.env.RATE_LIMIT_DRIVER = "upstash";
    expect(resolveRateLimitDriver()).toBe("upstash");
  });

  it("prefers Upstash when only credentials are configured", () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "token-value";
    expect(resolveRateLimitDriver()).toBe("upstash");
  });
});
