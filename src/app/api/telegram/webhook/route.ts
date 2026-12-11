import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import {
  getTelegramConfiguration,
  sendTelegramMessage,
  verifyTelegramWebhookSecret,
} from "@/lib/telegram";
import { parseTelegramCommand, runTelegramCommand } from "@/modules/telegram/commands";

/**
 * Telegram bot webhook.
 *
 * Accepts updates only when:
 *  - the integration is configured (token + owner chat id),
 *  - TELEGRAM_WEBHOOK_SECRET is set and matches Telegram's
 *    X-Telegram-Bot-Api-Secret-Token header (constant-time compare), and
 *  - the update comes from the configured owner chat.
 *
 * Everything else is answered 200 without doing work, so Telegram does not
 * retry and strangers cannot use the bot. Replies are read-only reports.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const log = logger.child("telegram:webhook");

/** Owner commands: 30 per 10 minutes is far above normal use. */
const COMMAND_RATE_LIMIT = { limit: 30, windowMs: 10 * 60_000 } as const;

interface TelegramUpdate {
  message?: {
    chat?: { id?: number | string };
    text?: string;
  };
  edited_message?: {
    chat?: { id?: number | string };
    text?: string;
  };
}

function textResponse(body: string, status: number): Response {
  return new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
}

function ok(): Response {
  return Response.json({ ok: true });
}

export async function POST(request: Request): Promise<Response> {
  const config = getTelegramConfiguration();

  if (!config.tokenConfigured) {
    return textResponse("telegram_not_configured", 503);
  }
  if (!config.webhookSecretConfigured) {
    // Refuse rather than accept unsigned updates: a discovered URL must not be
    // able to trigger messages. Set TELEGRAM_WEBHOOK_SECRET and re-register.
    log.error("telegram webhook refused because TELEGRAM_WEBHOOK_SECRET is not set");
    return textResponse("telegram_webhook_secret_not_configured", 503);
  }
  if (!verifyTelegramWebhookSecret(request.headers.get("x-telegram-bot-api-secret-token"))) {
    return textResponse("unauthorized", 401);
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return textResponse("invalid_json", 400);
  }

  const message = update.message ?? update.edited_message;
  const incomingChatId = message?.chat?.id === undefined ? null : String(message.chat.id);

  // Silently ignore updates from any other chat (including groups the bot is
  // added to by someone else).
  if (!incomingChatId || !config.chatId || incomingChatId !== config.chatId) {
    return ok();
  }

  const text = message?.text?.trim();
  if (!text) return ok();

  const command = parseTelegramCommand(text);
  if (!command) return ok(); // ordinary chatter is not echoed

  const limit = await rateLimit(`telegram:owner:${incomingChatId}`, COMMAND_RATE_LIMIT);
  if (!limit.allowed) {
    await sendTelegramMessage(
      incomingChatId,
      `Too many commands. Try again in ${limit.retryAfterSeconds}s.`,
    );
    return ok();
  }

  const reply = await runTelegramCommand(command);
  const result = await sendTelegramMessage(incomingChatId, reply);
  if (!result.delivered) {
    log.warn("telegram reply not delivered", { reason: result.reason ?? "unknown" });
  }
  return ok();
}

export function GET(): Response {
  return textResponse("method_not_allowed", 405);
}
