"use client";

import { useActionState } from "react";
import { CircleCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { redeemGiftAction } from "@/modules/billing/actions";
import { idleFormState } from "@/types/actions";

/**
 * Redeems a gift for the signed-in account. The server re-checks that the
 * account email matches the address the gift was sent to.
 */
export function GiftRedeemForm({ code }: { code: string }) {
  const [state, formAction, pending] = useActionState(redeemGiftAction, idleFormState);

  if (state.status === "success") {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-foreground">
        <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
        <div>
          <p className="font-medium">{state.message}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Access is active now. Manage or cancel it any time from Billing.
          </p>
        </div>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="code" value={code} />
      {state.status === "error" && state.message ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Redeeming…" : "Redeem this gift"}
      </Button>
      <p className="text-xs text-muted-foreground">
        The membership starts now and runs for the gifted plan&apos;s full period.
      </p>
    </form>
  );
}
