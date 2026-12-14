import { describe, expect, it } from "vitest";
import {
  buildRateLimitAlert,
  hashedSubject,
  policyFromKey,
} from "@/lib/abuse-monitor";

describe("policyFromKey", () => {
  it("reads the first segment of a limiter key", () => {
    expect(policyFromKey("login:203.0.113.10")).toBe("login");
    expect(policyFromKey("community:thread:user_123")).toBe("community");
    expect(policyFromKey("study:abc")).toBe("study");
  });

  it("sanitises unexpected characters and caps the length", () => {
    expect(policyFromKey("LOG IN<script>:x")).toBe("loginscript");
    expect(policyFromKey("a".repeat(80))).toHaveLength(40);
    expect(policyFromKey(":no-policy")).toBe("unknown");
  });
});

describe("hashedSubject", () => {
  it("is deterministic and short", () => {
    const first = hashedSubject("login:203.0.113.10");
    expect(first).toBe(hashedSubject("login:203.0.113.10"));
    expect(first).toHaveLength(12);
    expect(first).toMatch(/^[a-f0-9]+$/);
  });

  it("does not reveal the original identifier", () => {
    const subject = hashedSubject("login:person@example.com");
    expect(subject).not.toContain("person");
    expect(subject).not.toContain("example.com");
    expect(subject).not.toContain("login");
  });

  it("separates different subjects and policies", () => {
    expect(hashedSubject("login:1.2.3.4")).not.toBe(hashedSubject("login:5.6.7.8"));
    expect(hashedSubject("login:1.2.3.4")).not.toBe(hashedSubject("register:1.2.3.4"));
  });
});

describe("buildRateLimitAlert", () => {
  const base = {
    policy: "login",
    subject: "a1b2c3d4e5f6",
    limit: 10,
    windowSeconds: 300,
    retryAfterSeconds: 120,
    reviewUrl: "https://academy.example.com/admin/security",
  };

  it("reports the policy, limit, hashed subject and retry window", () => {
    const message = buildRateLimitAlert(base);
    expect(message).toContain("Rate limit triggered");
    expect(message).toContain("login");
    expect(message).toContain("10 per 300s");
    expect(message).toContain("a1b2c3d4e5f6");
    expect(message).toContain("120s");
    expect(message).toContain("https://academy.example.com/admin/security");
    expect(message).toContain("(hashed)");
  });

  it("strips markup smuggled into the policy or subject", () => {
    const message = buildRateLimitAlert({
      ...base,
      policy: "login<b>",
      subject: "a1b2c3d4e5f6<script>alert(1)",
    });
    expect(message).toContain("Policy: <code>loginb</code>");
    expect(message).not.toContain("<script>");
    expect(message).toContain("Subject: <code>a1b2c3d4e5f6</code>");
  });
});
