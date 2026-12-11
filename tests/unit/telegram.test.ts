import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  contactMessageAlert,
  escapeTelegramHtml,
  getTelegramConfiguration,
  relativeTime,
  resetTelegramLogThrottle,
  sendSuperuserMessage,
  sendTelegramMessage,
  verifyTelegramWebhookSecret,
} from "@/lib/telegram";
import { helpText, parseTelegramCommand } from "@/modules/telegram/commands";

const ENV_KEYS = [
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_SUPERUSER_CHAT_ID",
  "TELEGRAM_WEBHOOK_SECRET",
] as const;

const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of ENV_KEYS) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
  resetTelegramLogThrottle();
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("parseTelegramCommand", () => {
  it("recognises commands, bot suffixes and surrounding whitespace", () => {
    expect(parseTelegramCommand("/stats")).toBe("stats");
    expect(parseTelegramCommand("  /stats@NazbeenBot  ")).toBe("stats");
    expect(parseTelegramCommand("/START")).toBe("help");
    expect(parseTelegramCommand("/help now")).toBe("help");
    expect(parseTelegramCommand("/messages")).toBe("messages");
    expect(parseTelegramCommand("/activity")).toBe("activity");
    expect(parseTelegramCommand("/status")).toBe("status");
  });

  it("returns unknown for unrecognised commands", () => {
    expect(parseTelegramCommand("/admin")).toBe("unknown");
  });

  it("returns null for ordinary text", () => {
    expect(parseTelegramCommand("hello there")).toBeNull();
    expect(parseTelegramCommand("price /stats")).toBeNull();
    expect(parseTelegramCommand("")).toBeNull();
  });
});

describe("configuration and secrets", () => {
  it("reports unconfigured without env values", () => {
    expect(getTelegramConfiguration()).toEqual({
      configured: false,
      tokenConfigured: false,
      chatId: null,
      webhookSecretConfigured: false,
    });
  });

  it("requires token and chat id together", () => {
    process.env.TELEGRAM_BOT_TOKEN = "123456789:AA-token-value-with-enough-length";
    expect(getTelegramConfiguration().configured).toBe(false);
    process.env.TELEGRAM_SUPERUSER_CHAT_ID = "6906755958";
    expect(getTelegramConfiguration().configured).toBe(true);
  });

  it("verifies the webhook secret in constant time and rejects mismatches", () => {
    process.env.TELEGRAM_WEBHOOK_SECRET = "a".repeat(32);
    expect(verifyTelegramWebhookSecret("a".repeat(32))).toBe(true);
    expect(verifyTelegramWebhookSecret("b".repeat(32))).toBe(false);
    expect(verifyTelegramWebhookSecret("a".repeat(31))).toBe(false);
    expect(verifyTelegramWebhookSecret(null)).toBe(false);
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
    expect(verifyTelegramWebhookSecret("a".repeat(32))).toBe(false);
  });
});

describe("message formatting", () => {
  it("escapes HTML so user text cannot break parse mode", () => {
    expect(escapeTelegramHtml(`<b>Tom & Jerry's</b>`)).toBe("&lt;b&gt;Tom &amp; Jerry's&lt;/b&gt;");
  });

  it("builds a contact alert with escaped values and a link", () => {
    const text = contactMessageAlert({
      name: "<script>",
      subject: "A & B",
      inboxUrl: "https://example.com/admin/messages",
    });
    expect(text).toContain("&lt;script&gt;");
    expect(text).toContain("A &amp; B");
    expect(text).toContain("https://example.com/admin/messages");
    expect(text).not.toContain("<script>");
  });

  it("lists commands without leaking the token", () => {
    process.env.TELEGRAM_BOT_TOKEN = "123456789:secret-token-value-with-length";
    process.env.TELEGRAM_SUPERUSER_CHAT_ID = "6906755958";
    const text = helpText();
    expect(text).toContain("/status");
    expect(text).toContain("/stats");
    expect(text).toContain("/messages");
    expect(text).toContain("/activity");
    expect(text).toContain("6906755958");
    expect(text).not.toContain("secret-token-value");
  });

  it("formats relative times from real timestamps", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    expect(relativeTime(new Date("2026-12-10T11:59:40Z"), now)).toBe("just now");
    expect(relativeTime(new Date("2026-12-10T11:40:00Z"), now)).toBe("20m ago");
    expect(relativeTime(new Date("2026-12-10T06:00:00Z"), now)).toBe("6h ago");
    expect(relativeTime(new Date("2026-12-07T12:00:00Z"), now)).toBe("3d ago");
  });
});

describe("delivery", () => {
  it("does not call Telegram when unconfigured", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendSuperuserMessage("hello");
    expect(result).toEqual({
      delivered: false,
      skipped: true,
      reason: "Telegram is not configured (TELEGRAM_BOT_TOKEN / TELEGRAM_SUPERUSER_CHAT_ID)",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts HTML to the sendMessage endpoint without exposing the token", async () => {
    const token = "123456789:AA-token-value-with-enough-length";
    process.env.TELEGRAM_BOT_TOKEN = token;
    process.env.TELEGRAM_SUPERUSER_CHAT_ID = "6906755958";
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      expect(body.chat_id).toBe("6906755958");
      expect(body.parse_mode).toBe("HTML");
      expect(body.text).toBe("<b>hello</b>");
      expect(JSON.stringify(body)).not.toContain(token);
      return Response.json({ ok: true, result: { message_id: 1 } });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendSuperuserMessage("<b>hello</b>");
    expect(result).toEqual({ delivered: true, skipped: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]![0])).toContain(`/bot${token}/sendMessage`);
  });

  it("reports Telegram's own error description on rejection without retrying", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "123456789:AA-token-value-with-enough-length";
    const fetchMock = vi.fn(async () =>
      Response.json({ ok: false, description: "Bad Request: chat not found" }, { status: 400 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendTelegramMessage("123", "hi");
    expect(result.delivered).toBe(false);
    expect(result.reason).toBe("Bad Request: chat not found");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries one network failure on a fresh connection", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "123456789:AA-token-value-with-enough-length";
    let calls = 0;
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      calls += 1;
      if (calls === 1) throw new Error("network down");
      expect((init.headers as Record<string, string>).Connection).toBe("close");
      return Response.json({ ok: true, result: { message_id: 1 } });
    });
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendTelegramMessage("123", "hi");
    expect(result).toEqual({ delivered: true, skipped: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("turns repeated network failures into an honest failure result", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "123456789:AA-token-value-with-enough-length";
    const fetchMock = vi.fn(async () => {
      throw new Error("network down");
    });
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendTelegramMessage("123", "hi");
    expect(result).toEqual({
      delivered: false,
      skipped: false,
      reason: "Telegram request failed",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
