import { describe, expect, it } from "vitest";
import { EnvValidationError, parseEnv } from "@/lib/env";

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://user:pass@localhost:5432/db?schema=public",
  AUTH_SECRET: "a".repeat(48),
};

describe("parseEnv", () => {
  it("accepts a minimal valid configuration", () => {
    const env = parseEnv(baseEnv);
    expect(env.DATABASE_URL).toBe(baseEnv.DATABASE_URL);
    expect(env.NODE_ENV).toBe("test");
    expect(env.LOG_LEVEL).toBe("info"); // default
  });

  it("rejects a missing AUTH_SECRET", () => {
    const withoutSecret = {
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://user:pass@localhost:5432/db?schema=public",
    };
    try {
      parseEnv(withoutSecret);
      expect.unreachable("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as EnvValidationError).issues.join("\n")).toContain("AUTH_SECRET");
    }
  });

  it("rejects an AUTH_SECRET shorter than 32 characters", () => {
    try {
      parseEnv({ ...baseEnv, AUTH_SECRET: "too-short" });
      expect.unreachable("should have thrown");
    } catch (error) {
      expect((error as EnvValidationError).issues.join("\n")).toContain("at least 32");
    }
  });

  it("rejects a non-PostgreSQL DATABASE_URL", () => {
    try {
      parseEnv({ ...baseEnv, DATABASE_URL: "mysql://user:pass@localhost/db" });
      expect.unreachable("should have thrown");
    } catch (error) {
      expect((error as EnvValidationError).issues.join("\n")).toContain("PostgreSQL");
    }
  });

  it("rejects an empty DATABASE_URL", () => {
    try {
      parseEnv({ ...baseEnv, DATABASE_URL: "" });
      expect.unreachable("should have thrown");
    } catch (error) {
      expect((error as EnvValidationError).issues.join("\n")).toContain("DATABASE_URL");
    }
  });

  it("rejects an invalid LOG_LEVEL", () => {
    try {
      parseEnv({ ...baseEnv, LOG_LEVEL: "verbose" });
      expect.unreachable("should have thrown");
    } catch (error) {
      expect((error as EnvValidationError).issues.join("\n")).toContain("LOG_LEVEL");
    }
  });

  it("rejects an invalid AUTH_URL", () => {
    try {
      parseEnv({ ...baseEnv, AUTH_URL: "not-a-url" });
      expect.unreachable("should have thrown");
    } catch (error) {
      expect((error as EnvValidationError).issues.join("\n")).toContain("AUTH_URL");
    }
  });

  it("accepts optional future-phase variables and development flags", () => {
    const env = parseEnv({
      ...baseEnv,
      RESEND_API_KEY: "re_xxx",
      PAYSTACK_SECRET_KEY: "sk_test_x",
      AI_PROVIDER: "openai",
      SEED_DEMO_DATA: "true",
      LOG_LEVEL: "debug",
    });
    expect(env.RESEND_API_KEY).toBe("re_xxx");
    expect(env.SEED_DEMO_DATA).toBe(true);
    expect(env.LOG_LEVEL).toBe("debug");
  });

  it("treats blank optional 2FA and contact variables as unset", () => {
    const env = parseEnv({ ...baseEnv, TOTP_ENCRYPTION_KEY: "", CONTACT_INBOX_EMAIL: "" });
    expect(env.TOTP_ENCRYPTION_KEY).toBeUndefined();
    expect(env.CONTACT_INBOX_EMAIL).toBeUndefined();
  });

  it("still rejects a malformed CONTACT_INBOX_EMAIL", () => {
    expect(() => parseEnv({ ...baseEnv, CONTACT_INBOX_EMAIL: "not-an-address" })).toThrow(
      EnvValidationError,
    );
  });

  it("accepts both Google OAuth variable namings and keeps them optional", () => {
    const withoutGoogle = parseEnv(baseEnv);
    expect(withoutGoogle.AUTH_GOOGLE_ID).toBeUndefined();
    expect(withoutGoogle.GOOGLE_CLIENT_ID).toBeUndefined();

    const env = parseEnv({
      ...baseEnv,
      AUTH_GOOGLE_ID: "123.apps.googleusercontent.com",
      AUTH_GOOGLE_SECRET: "GOCSPX-test",
      GOOGLE_CLIENT_ID: "123.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "GOCSPX-test",
    });
    expect(env.AUTH_GOOGLE_ID).toBe("123.apps.googleusercontent.com");
    expect(env.AUTH_GOOGLE_SECRET).toBe("GOCSPX-test");
    expect(env.GOOGLE_CLIENT_ID).toBe("123.apps.googleusercontent.com");
    expect(env.GOOGLE_CLIENT_SECRET).toBe("GOCSPX-test");
  });

  it("validates the Telegram owner-bot variables when present", () => {
    const env = parseEnv({
      ...baseEnv,
      TELEGRAM_BOT_TOKEN: "123456789:AA-token-value-with-enough-length",
      TELEGRAM_SUPERUSER_CHAT_ID: "6906755958",
      TELEGRAM_WEBHOOK_SECRET: "a".repeat(32),
    });
    expect(env.TELEGRAM_SUPERUSER_CHAT_ID).toBe("6906755958");

    expect(() => parseEnv({ ...baseEnv, TELEGRAM_SUPERUSER_CHAT_ID: "not-a-chat-id" })).toThrow(
      EnvValidationError,
    );
    expect(() => parseEnv({ ...baseEnv, TELEGRAM_BOT_TOKEN: "missing-colon" })).toThrow(
      EnvValidationError,
    );
    expect(() => parseEnv({ ...baseEnv, TELEGRAM_WEBHOOK_SECRET: "short secret!" })).toThrow(
      EnvValidationError,
    );
  });
});
