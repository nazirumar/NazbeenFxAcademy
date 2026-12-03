"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/forms/password-field";
import { changePasswordAction } from "@/modules/auth/account-actions";
import { idleFormState } from "@/types/actions";

/**
 * Password change: verifies the current password, then signs the user out
 * everywhere (sessionVersion bump) — the new password is required to return.
 */
export function ChangePasswordForm() {
  const [state, formAction, pending] = useActionState(changePasswordAction, idleFormState);

  return (
    <form action={formAction} noValidate className="space-y-4">
      {state.status === "error" && state.message ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.message}
        </p>
      ) : null}

      <PasswordField
        id="current-password"
        label="Current password"
        autoComplete="current-password"
        error={state.fieldErrors?.currentPassword?.[0]}
        ariaInvalid={Boolean(state.fieldErrors?.currentPassword?.[0])}
      />

      <PasswordField
        id="new-password"
        label="New password"
        autoComplete="new-password"
        hint="At least 10 characters, with a letter and a number."
        error={state.fieldErrors?.newPassword?.[0]}
        ariaInvalid={Boolean(state.fieldErrors?.newPassword?.[0])}
      />

      <PasswordField
        id="confirm-password"
        label="Confirm new password"
        autoComplete="new-password"
        error={state.fieldErrors?.confirmPassword?.[0]}
        ariaInvalid={Boolean(state.fieldErrors?.confirmPassword?.[0])}
      />

      <Button type="submit" disabled={pending}>
        {pending ? "Updating…" : "Change password"}
      </Button>
      <p className="text-xs text-muted-foreground">
        For safety, changing your password signs you out on all devices — including this one.
      </p>
    </form>
  );
}
