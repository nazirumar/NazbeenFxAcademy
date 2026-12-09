"use client";

import { useActionState, useState } from "react";
import { Check, Copy, ShieldCheck, ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  confirmTwoFactorEnrollmentAction,
  disableTwoFactorAction,
  regenerateRecoveryCodesAction,
  startTwoFactorSetupAction,
  type TwoFactorEnrollState,
  type TwoFactorManageState,
  type TwoFactorSetupState,
} from "@/modules/auth/two-factor-actions";

const idleSetup: TwoFactorSetupState = { status: "idle" };
const idleEnroll: TwoFactorEnrollState = { status: "idle" };
const idleManage: TwoFactorManageState = { status: "idle" };

function formatSecret(secret: string): string {
  return secret.replace(/(.{4})/g, "$1 ").trim();
}

function RecoveryCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-2 rounded-lg border border-warning/40 bg-warning/10 p-4">
      <p className="text-sm font-medium text-foreground">
        Save these recovery codes now — they are shown once.
      </p>
      <p className="text-xs text-muted-foreground">
        Each code works once if you lose your authenticator app. Store them somewhere offline and
        private.
      </p>
      <div className="grid gap-1 font-mono text-sm text-foreground sm:grid-cols-2">
        {codes.map((code) => (
          <span key={code}>{code}</span>
        ))}
      </div>
      <Button type="button" size="sm" variant="outline" onClick={copy}>
        {copied ? (
          <Check className="size-3.5" aria-hidden="true" />
        ) : (
          <Copy className="size-3.5" aria-hidden="true" />
        )}
        {copied ? "Copied" : "Copy codes"}
      </Button>
    </div>
  );
}

export function TwoFactorSettings({
  enabled,
  confirmedAt,
  recoveryCodesRemaining,
}: {
  enabled: boolean;
  confirmedAt: string | null;
  recoveryCodesRemaining: number;
}) {
  const [setupState, setupAction, setupPending] = useActionState(
    startTwoFactorSetupAction,
    idleSetup,
  );
  const [enrollState, enrollAction, enrollPending] = useActionState(
    confirmTwoFactorEnrollmentAction,
    idleEnroll,
  );
  const [disableState, disableAction, disablePending] = useActionState(
    disableTwoFactorAction,
    idleManage,
  );
  const [regenState, regenAction, regenPending] = useActionState(
    regenerateRecoveryCodesAction,
    idleManage,
  );

  const turnedOff = disableState.status === "disabled";
  const isEnabled = (enabled || enrollState.status === "enrolled") && !turnedOff;
  const newCodes =
    enrollState.status === "enrolled"
      ? enrollState.recoveryCodes
      : regenState.status === "regenerated"
        ? regenState.recoveryCodes
        : null;

  const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

  if (!isEnabled) {
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <ShieldOff className="mt-0.5 size-4 text-muted-foreground" aria-hidden="true" />
          <div>
            <p className="text-sm text-foreground">Two-factor authentication is not enabled.</p>
            <p className="text-xs text-muted-foreground">
              Add a second step at sign-in with any authenticator app (Google Authenticator,
              1Password, Authy, …). Optional — your account is not forced into it.
            </p>
          </div>
        </div>

        {turnedOff ? (
          <p
            role="status"
            className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm"
          >
            Two-factor authentication is now disabled. A confirmation was added to your
            notifications.
          </p>
        ) : null}

        {setupState.status === "setup" ? (
          <div className="space-y-4 rounded-lg border border-border p-4">
            <p className="text-sm font-medium text-foreground">1. Scan this code</p>
            {/* Server-generated QR data URL for the otpauth:// URI. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={setupState.qrDataUrl}
              alt="QR code for your authenticator app"
              width={240}
              height={240}
              className="rounded-lg bg-white p-2"
            />
            <div className="space-y-1 text-xs text-muted-foreground">
              <p>Can&apos;t scan? Enter this key manually:</p>
              <code className="block rounded border border-border bg-muted/40 px-2 py-1 font-mono break-all text-foreground">
                {formatSecret(setupState.secret)}
              </code>
            </div>

            <form action={enrollAction} className="space-y-3 border-t border-border pt-4">
              <p className="text-sm font-medium text-foreground">2. Enter the 6-digit code</p>
              <Field>
                <FieldLabel htmlFor="two-factor-confirm-code">Code from your app</FieldLabel>
                <Input
                  id="two-factor-confirm-code"
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9 ]*"
                  maxLength={9}
                  required
                  className="max-w-40 font-mono tracking-widest"
                />
              </Field>
              {enrollState.status === "error" ? (
                <p role="alert" className="text-sm text-destructive">
                  {enrollState.message}
                </p>
              ) : null}
              <Button type="submit" disabled={enrollPending}>
                {enrollPending ? "Verifying…" : "Enable two-factor authentication"}
              </Button>
            </form>
          </div>
        ) : (
          <form action={setupAction}>
            <Button type="submit" variant="outline" disabled={setupPending}>
              {setupPending ? "Preparing…" : "Set up authenticator app"}
            </Button>
          </form>
        )}

        {setupState.status === "error" ? (
          <p role="alert" className="text-sm text-destructive">
            {setupState.message}
          </p>
        ) : null}
        {newCodes ? <RecoveryCodes codes={newCodes} /> : null}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <ShieldCheck className="mt-0.5 size-4 text-success" aria-hidden="true" />
        <div>
          <p className="text-sm text-foreground">
            Enabled
            {confirmedAt ? ` since ${dateFormatter.format(new Date(confirmedAt))}` : ""}.
          </p>
          <p className="text-xs text-muted-foreground">
            {recoveryCodesRemaining} unused recovery code{recoveryCodesRemaining === 1 ? "" : "s"}.
            Sign-in requires a code from your app; Google sign-in is refused for this account so the
            second factor cannot be bypassed.
          </p>
        </div>
      </div>

      {newCodes ? <RecoveryCodes codes={newCodes} /> : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <form action={regenAction} className="space-y-3 rounded-lg border border-border p-4">
          <h4 className="text-sm font-medium text-foreground">Replace recovery codes</h4>
          <p className="text-xs text-muted-foreground">
            Old codes stop working immediately. Confirm with your password.
          </p>
          <Field>
            <FieldLabel htmlFor="two-factor-regen-password">Password</FieldLabel>
            <Input
              id="two-factor-regen-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </Field>
          {regenState.status === "error" ? (
            <p role="alert" className="text-sm text-destructive">
              {regenState.message}
            </p>
          ) : null}
          <Button type="submit" variant="outline" size="sm" disabled={regenPending}>
            {regenPending ? "Generating…" : "Generate new codes"}
          </Button>
        </form>

        <form action={disableAction} className="space-y-3 rounded-lg border border-border p-4">
          <h4 className="text-sm font-medium text-foreground">Disable two-factor</h4>
          <p className="text-xs text-muted-foreground">
            Removes the second step. Confirm with your password and a current code.
          </p>
          <Field>
            <FieldLabel htmlFor="two-factor-disable-password">Password</FieldLabel>
            <Input
              id="two-factor-disable-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="two-factor-disable-code">
              Authenticator or recovery code
            </FieldLabel>
            <Input id="two-factor-disable-code" name="code" autoComplete="one-time-code" required />
          </Field>
          {disableState.status === "error" ? (
            <p role="alert" className="text-sm text-destructive">
              {disableState.message}
            </p>
          ) : null}
          <Button type="submit" variant="outline" size="sm" disabled={disablePending}>
            {disablePending ? "Disabling…" : "Disable two-factor"}
          </Button>
        </form>
      </div>
    </div>
  );
}
