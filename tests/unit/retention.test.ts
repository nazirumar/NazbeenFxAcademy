import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  deleteSecurityEvents: vi.fn(),
  deleteRateLimitBuckets: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    securityEvent: { deleteMany: mocks.deleteSecurityEvents },
    rateLimitBucket: { deleteMany: mocks.deleteRateLimitBuckets },
  },
}));

const { retentionCutoff, runRetentionSweep, SECURITY_EVENT_RETENTION_DAYS } = await import(
  "@/lib/retention"
);

describe("retentionCutoff", () => {
  it("subtracts the retention window in whole days", () => {
    const now = new Date("2026-12-13T12:00:00.000Z");
    expect(retentionCutoff(now).toISOString()).toBe("2026-06-16T12:00:00.000Z");
    expect(SECURITY_EVENT_RETENTION_DAYS).toBe(180);
  });

  it("honours a custom window", () => {
    const now = new Date("2026-12-13T00:00:00.000Z");
    expect(retentionCutoff(now, 1).toISOString()).toBe("2026-12-12T00:00:00.000Z");
  });
});

describe("runRetentionSweep", () => {
  beforeEach(() => {
    mocks.deleteSecurityEvents.mockReset().mockResolvedValue({ count: 4 });
    mocks.deleteRateLimitBuckets.mockReset().mockResolvedValue({ count: 7 });
  });

  it("only deletes reviewed events older than the cutoff", async () => {
    const now = new Date("2026-12-13T12:00:00.000Z");
    const summary = await runRetentionSweep(now);

    expect(mocks.deleteSecurityEvents).toHaveBeenCalledWith({
      where: { reviewed: true, createdAt: { lt: retentionCutoff(now) } },
    });
    expect(mocks.deleteRateLimitBuckets).toHaveBeenCalledWith({
      where: { expiresAt: { lt: now } },
    });
    expect(summary.reviewedSecurityEvents).toBe(4);
    expect(summary.expiredRateLimitBuckets).toBe(7);
    expect(summary.cutoff).toBe(retentionCutoff(now).toISOString());
  });
});
