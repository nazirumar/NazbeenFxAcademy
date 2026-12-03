"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/**
 * Starts checkout: POSTs to the server route, which initializes the Paystack
 * transaction and returns the authorization URL to redirect to. Amount and
 * plan data are resolved server-side only.
 */
export function CheckoutSummary({
  planSlug,
  amountLabel,
  recurring,
}: {
  planSlug: string;
  amountLabel: string;
  recurring: boolean;
}) {
  const [pending, startTransition] = useTransition();

  function start(): void {
    startTransition(async () => {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planSlug }),
      });
      const body = (await response.json()) as {
        ok: boolean;
        data?: { authorizationUrl: string | null; message?: string };
        error?: { message: string };
      };
      if (body.ok && body.data?.authorizationUrl) {
        window.location.href = body.data.authorizationUrl;
        return;
      }
      if (body.ok) {
        toast(body.data?.message ?? "Checkout is not available right now.");
        return;
      }
      toast.error(body.error?.message ?? "Checkout could not be started.");
    });
  }

  return (
    <div className="space-y-3">
      <Button size="lg" className="w-full" onClick={start} disabled={pending}>
        {pending ? "Starting secure checkout…" : `Pay ${amountLabel} with Paystack`}
      </Button>
      {recurring ? (
        <p className="text-xs text-muted-foreground">
          Recurring billing — renews automatically until cancelled. Cancel any time from Billing;
          access continues until the end of the paid period.
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">Redirects to Paystack&apos;s secure checkout page.</p>
    </div>
  );
}
