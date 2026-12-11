import "server-only";
import { timingSafeEqual } from "node:crypto";
import { logger } from "@/lib/logger";

/**
 * Telegram bot integration — owner alerts and on-demand platform information.
 *
 * Two directions, both real or nothing:
 *  - Outbound: the platform messages the configured SUPERUSER chat (new contact
 *    messages, test messages). Without TELEGRAM_BOT_TOKEN +
 *    TELEGRAM_SUPERUSER_CHAT_ID this is an honest no-op.
 *  - Inbound: /api/telegram/webhook answers commands from that same chat only.
 *    The endpoint requires TELEGRAM_WEBHOOK_SECRET (Telegram's
 *    X-Telegram-Bot-Api-Secret-Token header) — an unsigned webhook is refused,
 *    so a discovered URL cannot be used to trigger messages.
 *
 * A bot cannot start a conversation: the owner must press Start (or send any
 * message) in Telegram before the first outbound alert can be delivered.
 * Telegram's own error ("bot can't initiate conversation…") is reported
 * unchanged instead of being masked as success.
 *
 * The token is read from the environment and never logged, returned or put in
 * an error message.
 */

const log = logger.child("telegram");
const API_BASE = "https://api.telegram.org";
/** Per-attempt network budget; a retry follows one connection failure. */
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_ATTEMPTS = 2;
/** Telegram rejects sendMessage text longer than 4096 characters. */
const MAX_TEXT_LENGTH = 4_000;

export interface TelegramConfiguration {
  /** Token and superuser chat id are both present. */
  configured: boolean;
  tokenConfigured: boolean;
  chatId: string | null;
  /** A webhook secret is set (required for the inbound endpoint). */
  webhookSecretConfigured: boolean;
}

export function getTelegramConfiguration(): TelegramConfiguration {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
  const chatId = process.env.TELEGRAM_SUPERUSER_CHAT_ID?.trim() ?? "";
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? "";
  return {
    configured: Boolean(token && chatId),
    tokenConfigured: Boolean(token),
    chatId: chatId || null,
    webhookSecretConfigured: Boolean(secret),
  };
}

/** Constant-time check of Telegram's secret-token header. */
export function verifyTelegramWebhookSecret(headerValue: string | null): boolean {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? "";
  if (!expected || !headerValue) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(headerValue, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Escapes text for Telegram's HTML parse mode. */
export function escapeTelegramHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export interface TelegramSendResult {
  delivered: boolean;
  /** True when the integration is unconfigured — nothing was attempted. */
  skipped: boolean;
  /** Telegram's own description when delivery failed. Never contains the token. */
  reason?: string;
}

type MessageAttempt =
  | { outcome: "delivered" }
  | { outcome: "rejected"; reason: string }
  | { outcome: "network" };

async function postMessage(token: string, body: string): Promise<MessageAttempt> {
  try {
    const response = await fetch(`${API_BASE}/bot${token}/sendMessage`, {
      method: "POST",
      // Some networks drop reused keep-alive sockets to api.telegram.org,
      // which surfaces as UND_ERR_CONNECT_TIMEOUT on the second call. One
      // connection per message is cheap and reliable for a low-volume bot.
      headers: { "Content-Type": "application/json", Connection: "close" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const payload = (await response.json().catch(() => null)) as {
      ok?: boolean;
      description?: string;
    } | null;
    if (!response.ok || !payload?.ok) {
      return {
        outcome: "rejected",
        reason: payload?.description ?? `Telegram responded ${response.status}`,
      };
    }
    return { outcome: "delivered" };
  } catch {
    // Never log the request URL or the raw error: both can contain the token.
    return { outcome: "network" };
  }
}

/**
 * Sends one HTML message through the Bot API. Never throws: failures are
 * returned and logged (throttled) so a Telegram outage cannot break a request.
 * A network failure is retried once on a fresh connection; API rejections
 * (bad chat id, bot blocked, …) are reported immediately without retrying.
 */
export async function sendTelegramMessage(
  chatId: string,
  text: string,
): Promise<TelegramSendResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    return { delivered: false, skipped: true, reason: "TELEGRAM_BOT_TOKEN is not configured" };
  }
  const body = JSON.stringify({
    chat_id: chatId,
    text: text.length > MAX_TEXT_LENGTH ? `${text.slice(0, MAX_TEXT_LENGTH - 1)}…` : text,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
  });

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const result = await postMessage(token, body);
    if (result.outcome === "delivered") return { delivered: true, skipped: false };
    if (result.outcome === "rejected") {
      logFailure(result.reason);
      return { delivered: false, skipped: false, reason: result.reason };
    }
  }

  logFailure("Telegram request failed");
  return { delivered: false, skipped: false, reason: "Telegram request failed" };
}

/** Sends to the configured owner chat. Unconfigured is a no-op, never fake. */
export async function sendSuperuserMessage(text: string): Promise<TelegramSendResult> {
  const { configured, chatId } = getTelegramConfiguration();
  if (!configured || !chatId) {
    return {
      delivered: false,
      skipped: true,
      reason: "Telegram is not configured (TELEGRAM_BOT_TOKEN / TELEGRAM_SUPERUSER_CHAT_ID)",
    };
  }
  return sendTelegramMessage(chatId, text);
}

/** Owner alert for a newly stored contact message. */
export function contactMessageAlert(input: {
  name: string;
  subject: string;
  inboxUrl: string;
}): string {
  return [
    "📨 <b>New contact message</b>",
    `From: ${escapeTelegramHtml(input.name)}`,
    `Subject: ${escapeTelegramHtml(input.subject)}`,
    `Received: ${formatUtc(new Date())}`,
    "",
    `Open the inbox: ${input.inboxUrl}`,
  ].join("\n");
}

export function formatUtc(date: Date): string {
  return `${new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(date)} UTC`;
}

/** Human relative time for command replies (UTC-safe, no locale drift). */
export function relativeTime(date: Date, now = new Date()): string {
  const minutes = Math.round((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

/** Throttles failure logs so a blocked bot cannot flood the log stream. */
let lastFailureLogAt = 0;

function logFailure(reason: string): void {
  const now = Date.now();
  if (now - lastFailureLogAt < 5 * 60_000) return;
  lastFailureLogAt = now;
  log.warn("telegram delivery failed", { reason: reason.slice(0, 200) });
}

/** Test utility: clears the throttled failure log timestamp. */
export function resetTelegramLogThrottle(): void {
  lastFailureLogAt = 0;
}
