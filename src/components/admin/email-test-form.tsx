"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sendTestEmailAction } from "@/modules/admin/actions";

/**
 * Real delivery check: asks the server to send an actual email through the
 * configured transport and reports the provider's own answer. Disabled when
 * email is not configured — no fake "sent" state.
 */
export function TestEmailForm({
  defaultAddress,
  enabled,
}: {
  defaultAddress: string;
  enabled: boolean;
}) {
  const [to, setTo] = useState(defaultAddress);
  const [pending, startTransition] = useTransition();

  if (!enabled) {
    return (
      <p className="text-sm text-muted-foreground">
        Email delivery is not configured. Set <code className="font-mono">SMTP_HOST</code>,{" "}
        <code className="font-mono">SMTP_USER</code>, <code className="font-mono">SMTP_PASS</code> (and{" "}
        <code className="font-mono">EMAIL_FROM</code>), or configure Resend, then reload this page.
      </p>
    );
  }

  return (
    <form
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const result = await sendTestEmailAction({ to });
          if (!result.ok) {
            toast.error(result.error.message);
            return;
          }
          if (result.data.delivered) {
            toast.success(`Test email delivered to ${to} via ${result.data.provider}.`);
          } else {
            toast.error(
              `Not delivered: ${result.data.reason ?? "the provider rejected the message."}`,
            );
          }
        });
      }}
    >
      <div className="flex-1 space-y-2">
        <Label htmlFor="test-email-to">Send a test email to</Label>
        <Input
          id="test-email-to"
          type="email"
          required
          value={to}
          onChange={(event) => setTo(event.target.value)}
          autoComplete="email"
        />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Sending…" : "Send test email"}
      </Button>
    </form>
  );
}
