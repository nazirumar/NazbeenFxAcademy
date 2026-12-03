"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/forms/password-field";
import { resetPasswordAction } from "@/modules/auth/actions";
import { idleFormState } from "@/types/actions";

/** New-password form — the one-time token is validated server-side. */
export function ResetPasswordForm({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState(resetPasswordAction, idleFormState);

  return (
    <form action={formAction} noValidate className="space-y-4">
      <input type="hidden" name="token" value={token} />

      {state.status === "error" && state.message ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.message}
        </p>
      ) : null}

      <PasswordField
        id="reset-password"
        label="New password"
        autoComplete="new-password"
        hint="At least 10 characters, with a letter and a number."
        error={state.fieldErrors?.password?.[0]}
        ariaInvalid={Boolean(state.fieldErrors?.password?.[0])}
      />

      <PasswordField
        id="reset-confirm"
        label="Confirm new password"
        autoComplete="new-password"
        error={state.fieldErrors?.confirmPassword?.[0]}
        ariaInvalid={Boolean(state.fieldErrors?.confirmPassword?.[0])}
      />

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Updating…" : "Set new password"}
      </Button>
      <p className="text-xs text-muted-foreground">
        After the reset, you are signed out on every device and the link becomes invalid.
      </p>
    </form>
  );
}
