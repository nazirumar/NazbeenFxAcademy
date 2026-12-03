import { describe, expect, it, vi, afterEach } from "vitest";
import { rateLimit, resetRateLimits } from "@/lib/rate-limit";

afterEach(() => {
  resetRateLimits();
  vi.useRealTimers();
});

describe("rateLimit", () => {
  it("allows events up to the limit", () => {
    const key = "login:1.2.3.4";
    const opts = { limit: 3, windowMs: 60_000 };
    expect(rateLimit(key, opts).allowed).toBe(true);
    expect(rateLimit(key, opts).allowed).toBe(true);
    expect(rateLimit(key, opts).allowed).toBe(true);
    expect(rateLimit(key, opts).remaining).toBe(0);
  });

  it("blocks events beyond the limit and reports retry-after", () => {
    const key = "register:1.2.3.4";
    const opts = { limit: 2, windowMs: 60_000 };
    rateLimit(key, opts);
    rateLimit(key, opts);
    const blocked = rateLimit(key, opts);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it("tracks different keys independently", () => {
    const opts = { limit: 1, windowMs: 60_000 };
    expect(rateLimit("login:1.1.1.1", opts).allowed).toBe(true);
    expect(rateLimit("login:1.1.1.1", opts).allowed).toBe(false);
    expect(rateLimit("login:2.2.2.2", opts).allowed).toBe(true);
    expect(rateLimit("register:1.1.1.1", opts).allowed).toBe(true);
  });

  it("resets after the window elapses", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const key = "login:reset-test";
    const opts = { limit: 1, windowMs: 30_000 };
    expect(rateLimit(key, opts).allowed).toBe(true);
    expect(rateLimit(key, opts).allowed).toBe(false);

    vi.advanceTimersByTime(31_000);
    const result = rateLimit(key, opts);
    expect(result.allowed).toBe(true);
  });
});
