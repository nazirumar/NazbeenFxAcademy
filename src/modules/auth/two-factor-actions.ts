"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/authorization";
import { AUTH_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { clientKey } from "@/modules/auth/helpers";
import {
  confirmEnrollment,
  disableTwoFactor,
  regenerateRecoveryCodes,
  startEnrollment,
} from "@/modules/auth/two-factor";

/**
 * Self-service two-factor management. Every action re-reads the session user
 * (never a body-supplied id), rate-limits by client, and lets the service layer
 * verify password/code before changing state.
 */

export type TwoFactorSetupState =
  | { status: "idle" }
  | { status: "setup"; secret: string; uri: string; qrDataUrl: string }
  | { status: "error"; message: string };

export type TwoFactorEnrollState =
  | { status: "idle" }
  | { status: "enrolled"; recoveryCodes: string[] }
  | { status: "error"; message: string };

export type TwoFactorManageState =
  | { status: "idle" }
  | { status: "disabled" }
  | { status: "regenerated"; recoveryCodes: string[] }
  | { status: "error"; message: string };

async function guard(): Promise<{ ok: true; userId: string } | { ok: false; message: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Your session ended. Sign in again." };

  const limit = await rateLimit(await clientKey("two-factor-manage"), AUTH_RATE_LIMITS.twoFactorManage);
  if (!limit.allowed) {
    return {
      ok: false,
      message: `Too many attempts. Please try again in ${limit.retryAfterSeconds} seconds.`,
    };
  }
  return { ok: true, userId: user.id };
}

export async function startTwoFactorSetupAction(
  _prevState: TwoFactorSetupState,
  _formData: FormData,
): Promise<TwoFactorSetupState> {
  // Both parameters are required by the `useActionState` contract; this step
  // only starts a server-side enrolment, so there is no input to read.
  void _prevState;
  void _formData;

  const access = await guard();
  if (!access.ok) return { status: "error", message: access.message };

  const result = await startEnrollment(access.userId);
  if (!result.ok) return { status: "error", message: result.message };
  return {
    status: "setup",
    secret: result.secret,
    uri: result.uri,
    qrDataUrl: result.qrDataUrl,
  };
}

export async function confirmTwoFactorEnrollmentAction(
  _prevState: TwoFactorEnrollState,
  formData: FormData,
): Promise<TwoFactorEnrollState> {
  const access = await guard();
  if (!access.ok) return { status: "error", message: access.message };

  const code = String(formData.get("code") ?? "").trim();
  if (!code) return { status: "error", message: "Enter the 6-digit code from your app." };

  const result = await confirmEnrollment(access.userId, code);
  if (!result.ok) return { status: "error", message: result.message };

  revalidatePath("/dashboard/settings");
  return { status: "enrolled", recoveryCodes: result.recoveryCodes };
}

export async function disableTwoFactorAction(
  _prevState: TwoFactorManageState,
  formData: FormData,
): Promise<TwoFactorManageState> {
  const access = await guard();
  if (!access.ok) return { status: "error", message: access.message };

  const result = await disableTwoFactor(access.userId, {
    password: String(formData.get("password") ?? ""),
    code: String(formData.get("code") ?? "").trim(),
  });
  if (!result.ok) return { status: "error", message: result.message };

  revalidatePath("/dashboard/settings");
  return { status: "disabled" };
}

export async function regenerateRecoveryCodesAction(
  _prevState: TwoFactorManageState,
  formData: FormData,
): Promise<TwoFactorManageState> {
  const access = await guard();
  if (!access.ok) return { status: "error", message: access.message };

  const result = await regenerateRecoveryCodes(
    access.userId,
    String(formData.get("password") ?? ""),
  );
  if (!result.ok) return { status: "error", message: result.message };

  revalidatePath("/dashboard/settings");
  return { status: "regenerated", recoveryCodes: result.recoveryCodes };
}
