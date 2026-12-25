import { describe, expect, it } from "vitest";
import { CRON_JOBS, findCronJob, isCronJobName } from "@/config/cron-jobs";
import { isLocalBaseUrl } from "@/lib/app-url";
import { isAuthorizedCronRequest, readBearerToken } from "@/lib/cron-auth";

const SECRET = "test-cron-secret-value-32-characters";

describe("cron bearer auth", () => {
  it("extracts the token from a Bearer header", () => {
    expect(readBearerToken("Bearer abc123")).toBe("abc123");
    expect(readBearerToken("bearer   abc123  ")).toBe("abc123");
    expect(readBearerToken(null)).toBe("");
  });

  it("refuses every request when no secret is configured", () => {
    expect(isAuthorizedCronRequest(`Bearer ${SECRET}`, null)).toBe(false);
    expect(isAuthorizedCronRequest(`Bearer ${SECRET}`, "")).toBe(false);
  });

  it("accepts only an exact, constant-time match", () => {
    expect(isAuthorizedCronRequest(`Bearer ${SECRET}`, SECRET)).toBe(true);
    expect(isAuthorizedCronRequest(`Bearer ${SECRET}x`, SECRET)).toBe(false);
    expect(isAuthorizedCronRequest(`Bearer ${SECRET.slice(0, -1)}`, SECRET)).toBe(false);
    expect(isAuthorizedCronRequest("", SECRET)).toBe(false);
    expect(isAuthorizedCronRequest("Bearer ", SECRET)).toBe(false);
  });

  it("treats the Bearer prefix as optional (bare token still reads)", () => {
    expect(readBearerToken(SECRET)).toBe(SECRET);
  });
});

describe("cron job definitions", () => {
  it("exposes exactly the five documented jobs", () => {
    expect(CRON_JOBS.map((job) => job.name)).toEqual([
      "live-reminders",
      "subscriptions",
      "weekly-digest",
      "retention",
      "communications",
    ]);
  });

  it("has unique names, titles and scheduler paths", () => {
    for (const key of ["name", "title", "path"] as const) {
      const values = CRON_JOBS.map((job) => job[key]);
      expect(new Set(values).size).toBe(values.length);
    }
  });

  it("routes every job through /api/cron/<name>", () => {
    for (const job of CRON_JOBS) {
      expect(job.path).toBe(`/api/cron/${job.name}`);
      expect(job.schedule.timezone).toBeTruthy();
      expect(job.schedule.hours.length).toBeGreaterThan(0);
      expect(job.schedule.minutes.length).toBeGreaterThan(0);
    }
  });

  it("uses valid cron values (-1 or in range)", () => {
    const inRange = (value: number, max: number) => value === -1 || (value >= 0 && value <= max);
    for (const job of CRON_JOBS) {
      expect(job.schedule.hours.every((value) => inRange(value, 23))).toBe(true);
      expect(job.schedule.minutes.every((value) => inRange(value, 59))).toBe(true);
      expect(job.schedule.mdays.every((value) => value === -1 || (value >= 1 && value <= 31))).toBe(
        true,
      );
      expect(
        job.schedule.months.every((value) => value === -1 || (value >= 1 && value <= 12)),
      ).toBe(true);
      expect(job.schedule.wdays.every((value) => inRange(value, 6))).toBe(true);
    }
  });

  it("guards job names at the route boundary", () => {
    expect(isCronJobName("subscriptions")).toBe(true);
    expect(isCronJobName("weekly-digest")).toBe(true);
    expect(isCronJobName("drop-tables")).toBe(false);
    expect(findCronJob("weekly-digest")?.cadence).toContain("Monday");
  });
});

describe("public URL detection", () => {
  it("flags origins an external scheduler cannot reach", () => {
    expect(isLocalBaseUrl("http://localhost:3000")).toBe(true);
    expect(isLocalBaseUrl("http://127.0.0.1:3005")).toBe(true);
    expect(isLocalBaseUrl("http://192.168.1.20:3000")).toBe(true);
    expect(isLocalBaseUrl("http://10.0.0.5")).toBe(true);
    expect(isLocalBaseUrl("http://172.20.1.1")).toBe(true);
    expect(isLocalBaseUrl("http://academy.local")).toBe(true);
    expect(isLocalBaseUrl("not a url")).toBe(true);
  });

  it("accepts public HTTPS origins", () => {
    expect(isLocalBaseUrl("https://nazbeen.academy")).toBe(false);
    expect(isLocalBaseUrl("https://academy.example.com:8443")).toBe(false);
    expect(isLocalBaseUrl("http://172.32.0.1")).toBe(false);
    expect(isLocalBaseUrl("http://203.0.113.10")).toBe(false);
  });
});
