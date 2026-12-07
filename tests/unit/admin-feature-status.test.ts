import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getFeatureStatuses } from "@/modules/admin/queries";

/**
 * The admin overview must report readiness from live configuration: a shipped
 * integration without credentials is "needs configuration", never "live" and
 * never "in development". These are the regressions that produced the stale
 * "In development" list for Paystack, community and the AI tutor.
 */

const savedEnv = { ...process.env };

function feature(name: string) {
  const row = getFeatureStatuses().find((entry) => entry.name === name);
  if (!row) throw new Error(`missing feature row: ${name}`);
  return row;
}

beforeEach(() => {
  delete process.env.PAYSTACK_SECRET_KEY;
  delete process.env.AI_PROVIDER;
  delete process.env.AI_API_KEY;
  delete process.env.AI_BASE_URL;
});

afterEach(() => {
  process.env = { ...savedEnv };
});

describe("admin feature status", () => {
  it("reports payments live only when the Paystack secret key is present", () => {
    expect(feature("Memberships & payments (Paystack)").status).toBe("needs-configuration");

    process.env.PAYSTACK_SECRET_KEY = "sk_test_1234567890abcdef";
    expect(feature("Memberships & payments (Paystack)").status).toBe("live");
  });

  it("reports the AI tutor live only when a provider is configured", () => {
    expect(feature("AI tutor configuration").status).toBe("needs-configuration");

    process.env.AI_PROVIDER = "groq";
    process.env.AI_API_KEY = "test-key";
    const configured = feature("AI tutor configuration");
    expect(configured.status).toBe("live");
    expect(configured.detail).toContain("groq");
  });

  it("reports shipped capabilities that need no configuration as live", () => {
    for (const name of [
      "Accounts, auth & sessions",
      "Roles & server-side authorization",
      "Course & lesson management",
      "Community & moderation tools",
    ]) {
      expect(feature(name).status).toBe("live");
    }
  });

  it("does not report any listed capability as in development", () => {
    expect(getFeatureStatuses().some((entry) => entry.status === "in-development")).toBe(false);
  });
});
