"use server";

import { revalidatePath } from "next/cache";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { fail, ok, type ApiResult } from "@/types/api";
import { applyToProgram as applyToProgramService, withdrawProgramApplication as withdrawProgramApplicationService } from "@/modules/mentorship/programs";

/** Phase 13 student mentorship actions. */

export async function applyToProgramAction(programId: string, motivation: string, experience?: string | null): Promise<ApiResult<{ id: string; status: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/mentorship");
  const result = await applyToProgramService(user, programId, motivation, experience ?? null);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/dashboard/mentorship/applications");
  revalidatePath("/dashboard/mentorship");
  return ok(result.data);
}

export async function withdrawProgramApplicationAction(applicationId: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/mentorship/applications");
  const result = await withdrawProgramApplicationService(user, applicationId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/dashboard/mentorship/applications");
  return ok(result.data);
}
