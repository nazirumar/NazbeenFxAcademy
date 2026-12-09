"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { googleSignInAction, loginAction, twoFactorLoginAction } from "@/modules/auth/actions";
import { loginSchema, type LoginFormValues } from "@/modules/auth/schemas";
import { idleFormState } from "@/types/actions";

/**
 * Login form.
 *
 * Two steps when the account has an authenticator enrolled: the password step
 * only creates a short-lived challenge (so a stolen password alone is useless),
 * then a second form takes the 6-digit code or one unused recovery code. The
 * server action is attached as the form `action`, so submission works even
 * before hydration and is re-validated server-side.
 */
export function LoginForm({
  callbackUrl,
  googleEnabled = false,
}: {
  callbackUrl?: string;
  googleEnabled?: boolean;
}) {
  const [state, formAction, isPending] = useActionState(loginAction, idleFormState);
  const [codeState, codeFormAction, codePending] = useActionState(
    twoFactorLoginAction,
    idleFormState,
  );
  const [showPassword, setShowPassword] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    mode: "onTouched",
    defaultValues: { email: "", password: "" },
  });

  if (state.status === "two_factor") {
    return (
      <form action={codeFormAction} noValidate className="space-y-4">
        <input type="hidden" name="callbackUrl" value={callbackUrl ?? "/dashboard"} />

        <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2">
          <KeyRound className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <p className="text-sm text-foreground">{state.message}</p>
        </div>

        {codeState.status === "error" && codeState.message ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {codeState.message}
          </p>
        ) : null}

        <Field>
          <FieldLabel htmlFor="login-two-factor-code">
            {showRecovery ? "Recovery code" : "Authenticator code"}
          </FieldLabel>
          <Input
            id="login-two-factor-code"
            name="code"
            autoFocus
            autoComplete="one-time-code"
            inputMode={showRecovery ? "text" : "numeric"}
            required
            className="font-mono tracking-[0.3em]"
            placeholder={showRecovery ? "XXXXX-XXXXX-XXXXX" : "123456"}
          />
        </Field>

        <Button type="submit" className="w-full" disabled={codePending}>
          {codePending ? "Verifying…" : "Verify and sign in"}
        </Button>

        <button
          type="button"
          onClick={() => setShowRecovery((value) => !value)}
          className="mx-auto block text-sm text-primary underline-offset-4 hover:underline"
        >
          {showRecovery ? "Use my authenticator app instead" : "Lost your app? Use a recovery code"}
        </button>

        {codeState.status === "error" ? (
          <Link
            href="/login"
            className="mx-auto block text-center text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            Start over
          </Link>
        ) : null}
      </form>
    );
  }

  return (
    <div className="space-y-4">
      <form action={formAction} noValidate className="space-y-4">
        <input type="hidden" name="callbackUrl" value={callbackUrl ?? "/dashboard"} />
        {state.status === "error" && state.message ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {state.message}
          </p>
        ) : null}

        <Field data-invalid={form.formState.errors.email ? "" : undefined}>
          <FieldLabel htmlFor="login-email">Email</FieldLabel>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            aria-invalid={Boolean(form.formState.errors.email)}
            {...form.register("email")}
          />
          <FieldError>
            {form.formState.errors.email?.message ?? state.fieldErrors?.email?.[0]}
          </FieldError>
        </Field>

        <Field data-invalid={form.formState.errors.password ? "" : undefined}>
          <FieldLabel htmlFor="login-password">Password</FieldLabel>
          <div className="relative">
            <Input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              aria-invalid={Boolean(form.formState.errors.password)}
              className="pr-10"
              {...form.register("password")}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground"
            >
              {showPassword ? (
                <EyeOff className="size-4" aria-hidden="true" />
              ) : (
                <Eye className="size-4" aria-hidden="true" />
              )}
            </button>
          </div>
          <FieldError>
            {form.formState.errors.password?.message ?? state.fieldErrors?.password?.[0]}
          </FieldError>
        </Field>

        <div className="flex items-center justify-between gap-2 text-sm">
          <label htmlFor="login-remember" className="flex items-center gap-2 text-muted-foreground">
            <input
              id="login-remember"
              name="remember"
              type="checkbox"
              defaultChecked
              className="size-4 cursor-pointer accent-primary"
            />
            Remember me for 30 days
          </label>
          <Link
            href="/forgot-password"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        <Button type="submit" className="w-full" disabled={isPending}>
          {isPending ? "Signing in…" : "Sign in"}
        </Button>
      </form>

      {googleEnabled ? (
        <div className="space-y-3 border-t border-border pt-4">
          <div className="flex items-center gap-3 text-xs tracking-wide text-muted-foreground uppercase">
            <span className="h-px flex-1 bg-border" aria-hidden="true" />
            <span>or</span>
            <span className="h-px flex-1 bg-border" aria-hidden="true" />
          </div>
          <form action={googleSignInAction}>
            <input type="hidden" name="callbackUrl" value={callbackUrl ?? "/dashboard"} />
            <Button type="submit" variant="outline" className="w-full">
              Continue with Google
            </Button>
          </form>
          <p className="text-xs text-muted-foreground">
            Accounts with an authenticator app must sign in with email, password and code — Google
            sign-in is refused for those accounts so the second factor cannot be skipped.
          </p>
        </div>
      ) : null}
    </div>
  );
}
