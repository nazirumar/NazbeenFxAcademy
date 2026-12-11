/**
 * Registers and inspects the Telegram owner-bot webhook.
 *
 *   npm run telegram:setup                        # verify the token (getMe)
 *   npm run telegram:setup -- --set-webhook       # register APP_URL/api/telegram/webhook
 *   npm run telegram:setup -- --set-webhook --url https://example.com
 *   npm run telegram:setup -- --info              # current webhook state
 *   npm run telegram:setup -- --delete            # remove the webhook
 *   npm run telegram:setup -- --test              # send one message to the owner chat
 *
 * Reads .env.local first, then .env. The bot token and the webhook secret are
 * never printed; Telegram's own error description is shown verbatim.
 */
import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local" });
loadEnv();

const API_BASE = "https://api.telegram.org";

const args = process.argv.slice(2);
const hasFlag = (flag: string) => args.includes(flag);
const flagValue = (flag: string) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};

const token = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
const chatId = process.env.TELEGRAM_SUPERUSER_CHAT_ID?.trim() ?? "";
const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? "";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

if (!token) {
  fail(
    "TELEGRAM_BOT_TOKEN is not set. Add it to .env (see .env.example) or pass it in the environment.",
  );
}

async function call<T>(method: string, payload: Record<string, unknown> = {}): Promise<T> {
  const response = await fetch(`${API_BASE}/bot${token}/${method}`, {
    method: "POST",
    // Avoid reused keep-alive sockets: some networks time them out (the second
    // call then fails with UND_ERR_CONNECT_TIMEOUT even though the first
    // worked).
    headers: { "content-type": "application/json", connection: "close" },
    body: JSON.stringify(payload),
  });
  const data = (await response.json().catch(() => null)) as {
    ok?: boolean;
    result?: T;
    description?: string;
  } | null;
  if (!response.ok || !data?.ok) {
    throw new Error(`${method} failed: ${data?.description ?? `HTTP ${response.status}`}`);
  }
  return data.result as T;
}

function formatDate(unixSeconds?: number): string {
  if (!unixSeconds) return "never";
  return new Date(unixSeconds * 1000).toISOString();
}

async function main(): Promise<void> {
  const me = await call<{ id: number; username?: string; first_name: string }>("getMe");
  console.log(`Bot verified: @${me.username ?? me.first_name} (id ${me.id})`);

  const actions = ["--set-webhook", "--info", "--delete", "--test"].filter(hasFlag);
  if (actions.length === 0) {
    actions.push("--info");
  }

  if (actions.includes("--set-webhook")) {
    const baseUrl = (
      flagValue("--url") ??
      process.env.APP_URL ??
      process.env.NEXT_PUBLIC_APP_URL ??
      ""
    )
      .trim()
      .replace(/\/+$/, "");
    if (!baseUrl) fail("Set APP_URL or pass --url https://your-deployment");
    if (!baseUrl.startsWith("https://")) fail("The webhook URL must be https");
    if (!secret) {
      fail(
        "TELEGRAM_WEBHOOK_SECRET is not set. The webhook refuses unsigned updates, so set it before registering.",
      );
    }
    if (!/^[A-Za-z0-9_-]{16,256}$/.test(secret)) {
      fail("TELEGRAM_WEBHOOK_SECRET must be 16-256 characters of A-Z, a-z, 0-9, _ or -");
    }
    await call("setWebhook", {
      url: `${baseUrl}/api/telegram/webhook`,
      secret_token: secret,
      allowed_updates: ["message", "edited_message"],
      drop_pending_updates: false,
    });
    console.log(`Webhook registered: ${baseUrl}/api/telegram/webhook`);
  }

  if (actions.includes("--delete")) {
    await call("deleteWebhook", { drop_pending_updates: false });
    console.log("Webhook removed.");
  }

  if (actions.includes("--test")) {
    if (!chatId) fail("TELEGRAM_SUPERUSER_CHAT_ID is not set; nothing to send to.");
    await call("sendMessage", {
      chat_id: chatId,
      text: "Nazbeen Academy: Telegram delivery test. If you can read this, the bot works.",
      link_preview_options: { is_disabled: true },
    });
    console.log("Test message accepted by Telegram for the configured owner chat.");
  }

  if (actions.includes("--info")) {
    const info = await call<{
      url?: string;
      pending_update_count?: number;
      last_error_message?: string;
      last_error_date?: number;
      has_custom_certificate?: boolean;
    }>("getWebhookInfo");
    console.log(`Webhook URL: ${info.url || "(none)"}`);
    console.log(`Pending updates: ${info.pending_update_count ?? 0}`);
    if (info.last_error_message) {
      console.log(`Last error (${formatDate(info.last_error_date)}): ${info.last_error_message}`);
    } else {
      console.log("Last error: none");
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Telegram setup failed");
  process.exit(1);
});
