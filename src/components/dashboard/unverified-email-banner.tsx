"use client";

import { useActionState } from "react";
import { MailWarning } from "lucide-react";
import { Button } from "@/components/ui/button";
import { resendVerificationAction } from "@/modules/auth/account-actions";
import { idleFormState } from "@/types/actions";

/**
 * Banner shown while the signed-in account's email is unverified. The resend
 * action is real and rate-limited; when no email transport is configured the
 * response says so honestly (and, outside production, provides the fallback
 * link).
 */
export function UnverifiedEmailBanner() {
  const [state, formAction, pending] = useActionState(resendVerificationAction, idleFormState);

  return (
    <div
      role="status"
      className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3"
      aria-label="Email verification pending"
    >
      <div className="flex flex-wrap items-start gap-3">
        <MailWarning className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-foreground">
            Your email address is not verified yet
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Verifying unlocks sensitive account actions (email changes, account deletion). If the
            email never arrived, resend it below — if email delivery is not configured on this
            deployment, the response will say so instead of pretending.
          </p>
          {state.status === "success" && state.message ? (
            <p className="mt-2 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1.5 text-xs text-foreground">
              {state.message}
              {state.devLink ? (
                <>
                  {" "}
                  <a href={state.devLink} className="font-medium text-primary underline underline-offset-2">
                    Open verification link (development fallback)
                  </a>
                </>
              ) : null}
            </p>
          ) : null}
          {state.status === "error" && state.message ? (
            <p role="alert" className="mt-2 rounded-lg border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
              {state.message}
            </p>
          ) : null}
        </div>
        <form action={formAction}>
          <Button type="submit" variant="outline" size="sm" disabled={pending}>
            {pending ? "Sending…" : "Resend verification"}
          </Button>
        </form>
      </div>
    </div>
  );
}
