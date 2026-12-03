"use server";

import { revalidatePath } from "next/cache";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { fail, ok, type ApiResult } from "@/types/api";
import {
  createProgram, updateProgram, setProgramStatus, assignProgramMentor, decideProgramApplication,
} from "@/modules/mentorship/programs";
import { createNote, editNote, createMentorshipAssignment, updateMentorshipAssignment, moderateFeedback } from "@/modules/mentorship/workspace";
import { upsertAgreement, setAgreementStatus, recomputeCompensationRecords, recordRefundAdjustment } from "@/modules/instructors/compensation";
import type { MentorshipProgramType, MentorshipProgramStatus, MentorshipAssignmentStatus, NoteVisibility } from "@prisma/client";

/** Phase 13 admin + mentor actions (services own RBAC + audit). */

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

export async function saveProgramAction(formData: FormData): Promise<ApiResult<{ id: string; slug?: string }>> {
  const admin = await requireAuthenticatedUser("/admin/mentorship/programs");
  const id = text(formData, "id") || undefined;
  const maxParticipants = text(formData, "maxParticipants") ? Number(text(formData, "maxParticipants")) : null;
  const durationWeeks = text(formData, "durationWeeks") ? Number(text(formData, "durationWeeks")) : null;
  const priceReferenceMinor = text(formData, "priceReferenceMinor") ? Number(text(formData, "priceReferenceMinor")) : null;
  const input = {
    title: text(formData, "title"),
    description: text(formData, "description"),
    objectives: text(formData, "objectives"),
    type: text(formData, "type") as MentorshipProgramType,
    durationWeeks,
    maxParticipants,
    applicationDeadline: text(formData, "applicationDeadline") ? new Date(text(formData, "applicationDeadline")) : null,
    startsAt: text(formData, "startsAt") ? new Date(text(formData, "startsAt")) : null,
    endsAt: text(formData, "endsAt") ? new Date(text(formData, "endsAt")) : null,
    scheduleNote: text(formData, "scheduleNote") || null,
    eligibilityNote: text(formData, "eligibilityNote") || null,
    membershipPlanSlug: text(formData, "membershipPlanSlug") || null,
    priceReferenceMinor,
  };
  const result = id ? await updateProgram(admin, { id, ...input }) : await createProgram(admin, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/mentorship/programs");
  revalidatePath("/dashboard/mentorship");
  return ok(result.data);
}

export async function setProgramStatusAction(input: { programId: string; status: MentorshipProgramStatus }): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/mentorship/programs");
  const result = await setProgramStatus(admin, input.programId, input.status);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/mentorship/programs");
  revalidatePath("/dashboard/mentorship");
  return ok(result.data);
}

export async function assignProgramMentorAction(input: { programId: string; mentorId: string; isLead?: boolean; remove?: boolean }): Promise<ApiResult<{ assigned: boolean }>> {
  const admin = await requireAuthenticatedUser("/admin/mentorship/programs");
  const result = await assignProgramMentor(admin, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/mentorship/programs");
  return ok(result.data);
}

export async function decideProgramApplicationAction(input: { applicationId: string; decision: "start_review" | "accept" | "reject" | "waitlist"; note?: string }): Promise<ApiResult<{ status: string; enrolled: boolean }>> {
  const admin = await requireAuthenticatedUser("/admin/mentorship/applications");
  const result = await decideProgramApplication(admin, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/mentorship/applications");
  return ok(result.data);
}

export async function createNoteAction(formData: FormData): Promise<ApiResult<{ id: string }>> {
  const mentor = await requireAuthenticatedUser("/instructor/mentorship");
  const result = await createNote(mentor, {
    programId: text(formData, "programId"),
    studentId: text(formData, "studentId"),
    visibility: text(formData, "visibility") as NoteVisibility,
    title: text(formData, "title"),
    body: text(formData, "body"),
  });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/instructor/mentorship");
  return ok(result.data);
}

export async function editNoteAction(input: { noteId: string; title: string; body: string; visibility?: NoteVisibility }): Promise<ApiResult<{ id: string }>> {
  const mentor = await requireAuthenticatedUser("/instructor/mentorship");
  const result = await editNote(mentor, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/instructor/mentorship");
  return ok(result.data);
}

export async function createMentorAssignmentAction(formData: FormData): Promise<ApiResult<{ id: string }>> {
  const mentor = await requireAuthenticatedUser("/instructor/mentorship");
  const result = await createMentorshipAssignment(mentor, {
    programId: text(formData, "programId") || null,
    studentId: text(formData, "studentId"),
    title: text(formData, "title"),
    instructions: text(formData, "instructions"),
    refType: text(formData, "refType") || null,
    refId: text(formData, "refId") || null,
    refTitle: text(formData, "refTitle") || null,
    dueDate: text(formData, "dueDate") ? new Date(text(formData, "dueDate")) : null,
  });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/instructor/mentorship");
  return ok(result.data);
}

export async function updateMentorAssignmentAction(input: { assignmentId: string; asStudent?: boolean; status?: MentorshipAssignmentStatus; submissionNote?: string; feedback?: string }): Promise<ApiResult<{ id: string; status: string }>> {
  const user = await requireAuthenticatedUser("/instructor/mentorship");
  const result = await updateMentorshipAssignment(user, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/instructor/mentorship");
  return ok(result.data);
}

export async function moderateFeedbackAction(input: { feedbackId: string; status: "APPROVED" | "REMOVED"; note?: string }): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/instructors");
  const result = await moderateFeedback(admin, input.feedbackId, input.status, input.note);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/instructors");
  return ok(result.data);
}

export async function saveAgreementAction(formData: FormData): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/mentorship/agreements");
  const id = text(formData, "id") || undefined;
  const type = text(formData, "type") as "REVENUE_SHARE";
  const result = await upsertAgreement(admin, {
    ...(id ? { id } : {}),
    instructorId: text(formData, "instructorId"),
    type,
    courseId: text(formData, "courseId") || null,
    programId: text(formData, "programId") || null,
    fixedAmountMinor: text(formData, "fixedAmountMinor") ? Number(text(formData, "fixedAmountMinor")) : null,
    percentage: text(formData, "percentage") ? Number(text(formData, "percentage")) : null,
    currency: text(formData, "currency") || "USD",
    effectiveFrom: new Date(text(formData, "effectiveFrom")),
    effectiveTo: text(formData, "effectiveTo") ? new Date(text(formData, "effectiveTo")) : null,
    notes: text(formData, "notes") || null,
  });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/mentorship/agreements");
  return ok(result.data);
}

export async function setAgreementStatusAction(input: { agreementId: string; status: "DRAFT" | "ACTIVE" | "SUSPENDED" | "EXPIRED" }): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/mentorship/agreements");
  const result = await setAgreementStatus(admin, input.agreementId, input.status);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/mentorship/agreements");
  return ok(result.data);
}

export async function recomputeCompensationAction(agreementId: string): Promise<ApiResult<{ created: number }>> {
  const admin = await requireAuthenticatedUser("/admin/mentorship/agreements");
  const result = await recomputeCompensationRecords(admin, agreementId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/mentorship/agreements");
  return ok(result.data);
}

export async function recordRefundAction(input: { agreementId: string; sourceType: "REFUND" | "CHARGEBACK" | "ADJUSTMENT"; sourceId: string; amountMinor: number; currency: string; note?: string }): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/mentorship/agreements");
  const result = await recordRefundAdjustment(admin, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/mentorship/agreements");
  return ok(result.data);
}
