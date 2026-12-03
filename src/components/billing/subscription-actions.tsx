"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { cancelSubscriptionAction } from "@/modules/billing/actions";
import { idleFormState } from "@/types/actions";

/** Cancellation with the paid-through policy stated plainly. */
export function SubscriptionActions({
  subscriptionId,
  status,
  cancelAtPeriodEnd,
}: {
  subscriptionId: string;
  status: string;
  cancelAtPeriodEnd: boolean;
}) {
  const [state, formAction, pending] = useActionState(cancelSubscriptionAction, idleFormState);
  const cancellable = ["ACTIVE", "PENDING", "PAST_DUE"].includes(status);

  if (state.status === "success" && state.message) {
    return <p role="status" className="text-xs text-success">{state.message}</p>;
  }

  if (cancelAtPeriodEnd || status === "CANCELLED") {
    return (
      <p className="text-xs text-muted-foreground">
        Renewal is cancelled — access continues until the end of the paid period.
        {state.message ? <span className="block text-destructive">{state.message}</span> : null}
      </p>
    );
  }

  if (!cancellable) {
    return <p className="text-xs text-muted-foreground">This subscription is no longer active.</p>;
  }

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="subscriptionId" value={subscriptionId} />
      {state.status === "error" && state.message ? (
        <p role="alert" className="w-full text-xs text-destructive">{state.message}</p>
      ) : null}
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? "Requesting cancellation…" : "Cancel renewal"}
      </Button>
      <p className="text-xs text-muted-foreground">
        Stops future renewals. Access continues until the end of the paid period.
      </p>
    </form>
  );
}
