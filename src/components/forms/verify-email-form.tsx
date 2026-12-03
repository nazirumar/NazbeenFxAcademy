"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { verifyEmailAction } from "@/modules/auth/actions";
import { idleFormState } from "@/types/actions";

/**
 * Confirmation button for the token embedded in the verify-email link. The
 * token was already created for a specific purpose server-side; this form
 * simply submits it for validation and consumption.
 */
export function VerifyEmailForm({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState(verifyEmailAction, idleFormState);

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      {state.status === "error" && state.message ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Verifying…" : "Confirm my email address"}
      </Button>
    </form>
  );
}
