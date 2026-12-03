"use server";

import { revalidatePath } from "next/cache";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { fail, ok, type ApiResult } from "@/types/api";
import {
  saveApplication, withdrawApplication, reviewApplication, updateMyInstructorProfile,
  setInstructorProfileStatus, setVerification, listApplicationsForAdmin, listInstructorsForAdmin,
} from "@/modules/instructors/applications";
import {
  assignInstructorToCourse, setAssignmentStatus, removeAssignment, assignLessons,
} from "@/modules/instructors/assignments";
import { submitFeedback } from "@/modules/mentorship/workspace";
import { requestAppointment, studentAppointmentAction, mentorAppointmentAction, upsertAvailability, setAvailabilityException } from "@/modules/mentorship/appointments";
import type { CourseInstructorRole, CourseInstructorStatus, FeedbackExperience, InstructorApplicationStatus } from "@prisma/client";
import type { AssignmentPermission } from "@/modules/instructors/assignments";

/** Phase 13 server actions — identity from session; services own RBAC + audit. */

const URL_RE = /^https:\/\/[^\s]{4,200}$/;

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

export async function saveApplicationAction(formData: FormData): Promise<ApiResult<{ id: string; status: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/teaching/apply");
  const submit = formData.get("submit") === "1";
  const portfolioUrl = text(formData, "portfolioUrl") || null;
  const websiteUrl = text(formData, "websiteUrl") || null;
  const sampleUrl = text(formData, "sampleUrl") || null;
  for (const [label, url] of [["Portfolio", portfolioUrl], ["Website", websiteUrl], ["Sample", sampleUrl]] as const) {
    if (url && !URL_RE.test(url)) return fail("VALIDATION", `${label} URL must be a valid https URL.`);
  }
  const teachingYears = formData.get("teachingYears") ? Number(text(formData, "teachingYears")) : null;
  const result = await saveApplication(user, {
    fullName: text(formData, "fullName"),
    displayName: text(formData, "displayName"),
    biography: text(formData, "biography"),
    forexExperience: text(formData, "forexExperience"),
    expertise: text(formData, "expertise"),
    qualifications: text(formData, "qualifications"),
    certifications: text(formData, "certifications") || null,
    teachingYears,
    portfolioUrl, websiteUrl, sampleUrl,
    availability: text(formData, "availability") || null,
  }, { submit, documents: undefined });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/dashboard/teaching/apply");
  return ok(result.data);
}

export async function withdrawApplicationAction(applicationId: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/teaching/apply");
  const result = await withdrawApplication(user, applicationId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/dashboard/teaching/apply");
  return ok(result.data);
}

export async function reviewApplicationAction(input: { applicationId: string; action: "start_review" | "request_info" | "approve" | "reject"; note?: string }): Promise<ApiResult<{ status: string }>> {
  const admin = await requireAuthenticatedUser("/admin/instructors/applications");
  const result = await reviewApplication(admin, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/instructors/applications");
  revalidatePath("/admin/instructors");
  return ok(result.data);
}

export async function listApplicationsAdminAction(status?: InstructorApplicationStatus) {
  const admin = await requireAuthenticatedUser("/admin/instructors/applications");
  return listApplicationsForAdmin(admin, status);
}

export async function listInstructorsAdminAction() {
  const admin = await requireAuthenticatedUser("/admin/instructors");
  return listInstructorsForAdmin(admin);
}

export async function updateProfileAction(formData: FormData): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/instructor/profile");
  const parseList = (value: string) => value.split(/[,;\n]/).map((part) => part.trim()).filter(Boolean);
  const result = await updateMyInstructorProfile(user, {
    headline: text(formData, "headline") || undefined,
    biography: formData.get("biography") !== null ? text(formData, "biography") : undefined,
    expertise: formData.get("expertise") !== null ? parseList(text(formData, "expertise")) : undefined,
    teachingSubjects: formData.get("teachingSubjects") !== null ? parseList(text(formData, "teachingSubjects")) : undefined,
    experienceNote: text(formData, "experienceNote") || undefined,
    links: {
      portfolio: text(formData, "portfolioUrl") || null,
      website: text(formData, "websiteUrl") || null,
      sample: text(formData, "sampleUrl") || null,
    },
    contactPreference: text(formData, "contactPreference") || undefined,
  });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/instructor/profile");
  return ok(result.data);
}

export async function setProfileStatusAction(input: { profileId: string; status: "DRAFT" | "PUBLISHED" | "UNPUBLISHED"; viaAdmin?: boolean }): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/instructor/profile");
  const result = await setInstructorProfileStatus(user, input.profileId, input.status, input.viaAdmin ?? false);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/instructor/profile");
  return ok(result.data);
}

export async function setVerificationAction(input: { profileId: string; verified: boolean; note: string }): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/instructors");
  const result = await setVerification(admin, input.profileId, input.verified, input.note);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/instructors");
  return ok(result.data);
}

export async function assignInstructorAction(formData: FormData): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/instructors/assignments");
  const permissionsRaw = formData.getAll("permissions").map(String).filter(Boolean) as AssignmentPermission[];
  const startsAt = text(formData, "startsAt") ? new Date(text(formData, "startsAt")) : null;
  const endsAt = text(formData, "endsAt") ? new Date(text(formData, "endsAt")) : null;
  const result = await assignInstructorToCourse(admin, {
    courseId: text(formData, "courseId"),
    instructorId: text(formData, "instructorId"),
    role: (text(formData, "role") || "SUPPORTING") as CourseInstructorRole,
    permissions: formData.get("useDefaults") === "1" ? null : permissionsRaw.length > 0 ? permissionsRaw : null,
    responsibilities: text(formData, "responsibilities") || null,
    startsAt,
    endsAt,
  });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/instructors/assignments");
  return ok(result.data);
}

export async function setAssignmentStatusAction(input: { assignmentId: string; status: CourseInstructorStatus }): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/instructors/assignments");
  const result = await setAssignmentStatus(admin, input.assignmentId, input.status);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/instructors/assignments");
  return ok(result.data);
}

export async function removeAssignmentAction(assignmentId: string): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/instructors/assignments");
  const result = await removeAssignment(admin, assignmentId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/instructors/assignments");
  return ok(result.data);
}

export async function assignLessonsAction(input: { assignmentId: string; lessonIds: string[] }): Promise<ApiResult<{ count: number }>> {
  const admin = await requireAuthenticatedUser("/admin/instructors/assignments");
  const result = await assignLessons(admin, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/instructors/assignments");
  return ok(result.data);
}

export async function submitFeedbackAction(formData: FormData): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/instructors");
  const result = await submitFeedback(user, {
    instructorId: text(formData, "instructorId"),
    experienceType: (text(formData, "experienceType") || "COURSE") as FeedbackExperience,
    courseId: text(formData, "courseId") || null,
    programId: text(formData, "programId") || null,
    clarity: Number(text(formData, "clarity")),
    helpfulness: Number(text(formData, "helpfulness")),
    organization: Number(text(formData, "organization")),
    responsiveness: Number(text(formData, "responsiveness")),
    comment: text(formData, "comment"),
  });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/dashboard/instructors");
  return ok(result.data);
}

export async function bookAppointmentAction(input: { mentorId: string; startUtc: string; topic: string; studentNote?: string; timezone: string; programId?: string }): Promise<ApiResult<{ id: string; status: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/mentorship");
  const result = await requestAppointment(user, {
    mentorId: input.mentorId,
    startUtc: new Date(input.startUtc),
    topic: input.topic,
    studentNote: input.studentNote ?? null,
    timezone: input.timezone,
    programId: input.programId ?? null,
  });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/dashboard/mentorship/sessions");
  return ok(result.data);
}

export async function studentAppointmentActionAction(input: { appointmentId: string; action: "cancel" | "reschedule"; newStartUtc?: string; reason?: string }): Promise<ApiResult<{ status: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/mentorship/sessions");
  const result = await studentAppointmentAction(user, {
    appointmentId: input.appointmentId,
    action: input.action,
    newStartUtc: input.newStartUtc ? new Date(input.newStartUtc) : undefined,
    reason: input.reason,
  });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/dashboard/mentorship/sessions");
  return ok(result.data);
}

export async function mentorAppointmentActionAction(input: { appointmentId: string; action: "confirm" | "reject" | "complete" | "no_show" | "cancel"; mentorNote?: string }): Promise<ApiResult<{ status: string }>> {
  const mentor = await requireAuthenticatedUser("/instructor/mentorship");
  const result = await mentorAppointmentAction(mentor, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/instructor/mentorship");
  return ok(result.data);
}

export async function saveAvailabilityAction(formData: FormData): Promise<ApiResult<{ count: number }>> {
  const mentor = await requireAuthenticatedUser("/instructor/availability");
  const rulesRaw = text(formData, "rules");
  let rules: { weekday: number; startTime: string; endTime: string; slotMinutes?: number; bufferMinutes?: number; minNoticeHours?: number; maxWindowDays?: number }[] = [];
  try {
    rules = JSON.parse(rulesRaw) as typeof rules;
  } catch {
    return fail("VALIDATION", "Invalid availability rules payload.");
  }
  const result = await upsertAvailability(mentor, { rules, timezone: text(formData, "timezone") || "UTC" });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/instructor/availability");
  return ok(result.data);
}

export async function addExceptionAction(input: { date: string; kind: "UNAVAILABLE" | "CUSTOM_HOURS"; startTime?: string; endTime?: string }): Promise<ApiResult<{ id: string }>> {
  const mentor = await requireAuthenticatedUser("/instructor/availability");
  const result = await setAvailabilityException(mentor, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/instructor/availability");
  return ok(result.data);
}
