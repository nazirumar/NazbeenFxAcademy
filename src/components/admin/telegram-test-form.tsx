"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { sendTelegramTestAction } from "@/modules/admin/actions";

/**
 * Real Telegram delivery check: sends one message to the configured owner chat
 * and reports Telegram's own answer. Disabled when the bot or the signed
 * webhook is not configured — no fake "sent" state.
 *
 * A bot cannot start a chat: the owner must press Start in Telegram once, or
 * Telegram rejects the message with "bot can't initiate conversation".
 */
export function TestTelegramForm({
  configured,
  webhookSecretConfigured,
}: {
  configured: boolean;
  webhookSecretConfigured: boolean;
}) {
  const [pending, startTransition] = useTransition();

  if (!configured) {
    return (
      <p className="text-sm text-muted-foreground">
        Telegram is not configured. Set <code className="font-mono">TELEGRAM_BOT_TOKEN</code>,{" "}
        <code className="font-mono">TELEGRAM_SUPERUSER_CHAT_ID</code> and{" "}
        <code className="font-mono">TELEGRAM_WEBHOOK_SECRET</code>, then register the webhook with{" "}
        <code className="font-mono">npm run telegram:setup -- --set-webhook</code>.
      </p>
    );
  }

  if (!webhookSecretConfigured) {
    return (
      <p className="text-sm text-muted-foreground">
        The bot and owner chat are configured, but{" "}
        <code className="font-mono">TELEGRAM_WEBHOOK_SECRET</code> is unset, so the webhook refuses
        commands. Set the secret and run{" "}
        <code className="font-mono">npm run telegram:setup -- --set-webhook</code>.
      </p>
    );
  }

  return (
    <Button
      type="button"
      disabled={pending}
      onClick={() => {
        startTransition(async () => {
          const result = await sendTelegramTestAction();
          if (!result.ok) {
            toast.error(result.error.message);
            return;
          }
          if (result.data.delivered) {
            toast.success("Test message delivered to the owner chat.");
          } else {
            toast.error(`Not delivered: ${result.data.reason ?? "Telegram rejected the message."}`);
          }
        });
      }}
    >
      {pending ? "Sending…" : "Send test message"}
    </Button>
  );
}
