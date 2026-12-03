"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { adminRetryWebhookAction } from "@/modules/billing/actions";
import { idleFormState } from "@/types/actions";

export function WebhookRetryForm({ eventId }: { eventId: string }) {
  const [state, formAction, pending] = useActionState(adminRetryWebhookAction, idleFormState);
  return (
    <form action={formAction} className="inline-flex items-center gap-2">
      <input type="hidden" name="eventId" value={eventId} />
      {state.message ? <span className="text-xs text-destructive">{state.message}</span> : null}
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? "Retrying…" : "Retry"}
      </Button>
    </form>
  );
}
