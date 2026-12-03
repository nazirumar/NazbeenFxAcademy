"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordField } from "@/components/forms/password-field";
import { registerAction } from "@/modules/auth/actions";
import { registerSchema, type RegisterFormValues } from "@/modules/auth/schemas";
import { idleFormState } from "@/types/actions";

/**
 * Registration form — progressive enhancement pattern: the server action is
 * the form's `action` (works pre-hydration, server-validated), while React
 * Hook Form gives instant client-side feedback on blur/change.
 */
export function RegisterForm() {
  const [state, formAction, isPending] = useActionState(registerAction, idleFormState);

  const form = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    mode: "onTouched",
    defaultValues: { name: "", email: "", password: "", confirmPassword: "", acceptTerms: false },
  });

  const serverError = (field: keyof RegisterFormValues): string | undefined =>
    state.fieldErrors?.[field]?.[0];

  return (
    <form action={formAction} noValidate className="space-y-4">
      {state.status === "error" && state.message ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {state.message}
        </p>
      ) : null}

      <Field data-invalid={form.formState.errors.name ? "" : undefined}>
        <FieldLabel htmlFor="register-name">Full name</FieldLabel>
        <Input
          id="register-name"
          type="text"
          autoComplete="name"
          placeholder="Alex Trader"
          aria-invalid={Boolean(form.formState.errors.name)}
          {...form.register("name")}
        />
        <FieldError>
          {form.formState.errors.name?.message ?? serverError("name")}
        </FieldError>
      </Field>

      <Field data-invalid={form.formState.errors.email ? "" : undefined}>
        <FieldLabel htmlFor="register-email">Email</FieldLabel>
        <Input
          id="register-email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          aria-invalid={Boolean(form.formState.errors.email)}
          {...form.register("email")}
        />
        <FieldError>
          {form.formState.errors.email?.message ?? serverError("email")}
        </FieldError>
      </Field>

      <PasswordField
        id="register-password"
        label="Password"
        autoComplete="new-password"
        hint="At least 10 characters, with a letter and a number."
        error={form.formState.errors.password?.message ?? serverError("password")}
        registration={form.register("password")}
        ariaInvalid={Boolean(form.formState.errors.password)}
      />

      <PasswordField
        id="register-confirm"
        label="Confirm password"
        autoComplete="new-password"
        error={form.formState.errors.confirmPassword?.message ?? serverError("confirmPassword")}
        registration={form.register("confirmPassword")}
        ariaInvalid={Boolean(form.formState.errors.confirmPassword)}
      />

      <Field data-invalid={form.formState.errors.acceptTerms ? "" : undefined}>
        <label
          htmlFor="register-terms"
          className="flex items-start gap-2.5 text-sm text-muted-foreground"
        >
          <input
            id="register-terms"
            type="checkbox"
            className="mt-0.5 size-4 shrink-0 cursor-pointer accent-primary"
            aria-invalid={Boolean(form.formState.errors.acceptTerms)}
            {...form.register("acceptTerms")}
          />
          <span>
            I understand Nazbeen Academy is for education only, that trading involves substantial
            risk of loss, and I accept the{" "}
            <Link href="/terms" className="font-medium text-primary underline-offset-4 hover:underline">
              Terms of Service
            </Link>{" "}
            and{" "}
            <Link href="/privacy" className="font-medium text-primary underline-offset-4 hover:underline">
              Privacy Policy
            </Link>
            .
          </span>
        </label>
        <FieldError>
          {form.formState.errors.acceptTerms?.message ?? serverError("acceptTerms")}
        </FieldError>
      </Field>

      <Button type="submit" className="w-full" disabled={isPending}>
        {isPending ? "Creating account…" : "Create account"}
      </Button>
    </form>
  );
}
