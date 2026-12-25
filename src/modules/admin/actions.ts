"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/authorization";
import { hasPermission } from "@/modules/auth/roles";
import { changeUserRole, changeUserStatus, type AdminActor } from "@/modules/admin/service";
import type { FormState } from "@/types/actions";

/**
 * Admin student-management server actions. Authorization is re-verified on
 * every call; the service layer double-checks permission and management
 * rules (never self, rank strictly above target, last-SUPER_ADMIN lockout).
 */

async function resolveActor(): Promise<AdminActor | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    canManageStudents: hasPermission(user, "students:manage"),
    canPromote: hasPermission(user, "users:promote"),
  };
}

export async function adminChangeStatusAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const actor = await resolveActor();
  if (!actor) redirect("/login?callbackUrl=%2Fadmin%2Fstudents");

  const targetId = String(formData.get("targetId") ?? "");
  if (!targetId) return { status: "error", message: "Missing target account." };

  const result = await changeUserStatus(actor, targetId, {
    status: formData.get("status"),
    reason: formData.get("reason") || undefined,
  });

  if (!result.ok) return { status: "error", message: result.error.message };

  revalidatePath(`/admin/students/${targetId}`);
  revalidatePath("/admin/students");
  return { status: "success", message: `Account status set to ${result.data.status}.` };
}

export async function adminChangeRoleAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const actor = await resolveActor();
  if (!actor) redirect("/login?callbackUrl=%2Fadmin%2Fstudents");

  const targetId = String(formData.get("targetId") ?? "");
  if (!targetId) return { status: "error", message: "Missing target account." };

  const result = await changeUserRole(actor, targetId, {
    role: formData.get("role"),
    reason: formData.get("reason") || undefined,
  });

  if (!result.ok) return { status: "error", message: result.error.message };

  revalidatePath(`/admin/students/${targetId}`);
  revalidatePath("/admin/students");
  return { status: "success", message: `Account role set to ${result.data.role}.` };
}
import { requireAuthenticatedUser } from "@/lib/authorization";

// --- Phase 14 — platform operations actions -------------------------------------

import { fail, ok, type ApiResult } from "@/types/api";
import {
  addAdminNote,
  decideApprovalRequest,
  createApprovalRequest,
} from "@/modules/admin/operations";
import {
  reviewSecurityEvent,
  sendAnnouncement,
  estimateAudience,
  sendTestEmail,
  sendTelegramTest,
} from "@/modules/admin/observability";
import { setSetting, upsertFlag, createExportJob, type ExportKind } from "@/modules/admin/platform";

function toApiResult<T>(
  result: { ok: true; data: T } | { ok: false; code: string; message: string },
): ApiResult<T> {
  if (result.ok) return ok(result.data);
  return fail("VALIDATION" as never, result.message);
}

export async function addAdminNoteAction(input: {
  userId: string;
  note: string;
}): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/users");
  return toApiResult(await addAdminNote(admin, input));
}

export async function createApprovalRequestAction(input: {
  kind: "GRANT_SUPER_ADMIN" | "CRITICAL_FLAG" | "CRITICAL_SETTING";
  targetId?: string;
  targetLabel?: string;
  reason: string;
}): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/roles");
  return toApiResult(await createApprovalRequest(admin, input));
}

export async function decideApprovalAction(input: {
  requestId: string;
  approve: boolean;
  note?: string;
}): Promise<ApiResult<{ status: string }>> {
  const admin = await requireAuthenticatedUser("/admin/roles");
  const result = await decideApprovalRequest(admin, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/roles");
  return ok(result.data);
}

export async function reviewSecurityEventAction(input: {
  eventId: string;
  notes?: string;
  escalate?: boolean;
}): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/security");
  const result = await reviewSecurityEvent(admin, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/security");
  return ok(result.data);
}

export async function estimateAudienceAction(
  audience: "ALL" | "STUDENTS" | "INSTRUCTORS" | "ACTIVE_SUBSCRIBERS",
): Promise<ApiResult<{ count: number }>> {
  const admin = await requireAuthenticatedUser("/admin/notifications");
  return toApiResult(await estimateAudience(admin, audience));
}

export async function sendAnnouncementAction(input: {
  audience: "ALL" | "STUDENTS" | "INSTRUCTORS" | "ACTIVE_SUBSCRIBERS";
  title: string;
  message: string;
  confirmed: boolean;
}): Promise<ApiResult<{ recipients: number; emailSkipped: boolean }>> {
  const admin = await requireAuthenticatedUser("/admin/notifications");
  const result = await sendAnnouncement(admin, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/notifications");
  return ok(result.data);
}

export async function sendTestEmailAction(input: {
  to: string;
}): Promise<ApiResult<{ delivered: boolean; provider: string; reason?: string }>> {
  const admin = await requireAuthenticatedUser("/admin/system/health");
  const result = await sendTestEmail(admin, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/system/health");
  return ok(result.data);
}

export async function sendTelegramTestAction(): Promise<
  ApiResult<{ delivered: boolean; reason?: string }>
> {
  const admin = await requireAuthenticatedUser("/admin/system/health");
  const result = await sendTelegramTest(admin);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/system/health");
  return ok(result.data);
}

export async function setSettingAction(input: {
  key: string;
  value: string;
  criticalConfirmation?: string;
}): Promise<ApiResult<{ key: string }>> {
  const admin = await requireAuthenticatedUser("/admin/settings");
  const result = await setSetting(admin, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/settings");
  if (input.key.startsWith("brand.") || input.key.startsWith("platform.display_") || input.key.startsWith("platform.tagline") || input.key.startsWith("platform.description") || input.key.startsWith("platform.support_") || input.key.startsWith("platform.social_")) {
    revalidatePath("/", "layout");
    revalidatePath("/admin/brand");
  }
  return ok(result.data);
}

export async function upsertFlagAction(input: {
  key: string;
  description?: string;
  enabled: boolean;
  roles?: string[];
  criticalConfirmation?: string;
}): Promise<ApiResult<{ key: string }>> {
  const admin = await requireAuthenticatedUser("/admin/feature-flags");
  const result = await upsertFlag(admin, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/feature-flags");
  return ok(result.data);
}

export async function createExportJobAction(input: {
  kind: string;
  format: "CSV" | "JSON";
  from?: string;
  to?: string;
  status?: string;
}): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/reports");
  const result = await createExportJob(admin, { ...input, kind: input.kind as ExportKind });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/reports");
  return ok(result.data);
}
