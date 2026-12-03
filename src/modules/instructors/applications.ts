import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { hasPermission } from "@/modules/auth/roles";
import { slugify } from "@/lib/slug";
import { logger } from "@/lib/logger";
import type { SessionUser } from "@/types/auth";
import type { InstructorApplicationStatus, InstructorVisibility, InstructorProfileStatus, Prisma } from "@prisma/client";

/**
 * Phase 13 — instructor applications, profiles and verification.
 *
 * Security invariants:
 * - An applicant can never decide (approve/reject) their own application; the
 *   service refuses and records an audit entry.
 * - The verification badge is granted ONLY by authorized admins through
 *   `setVerification` — self-submitted data never creates it, and nothing on
 *   the platform claims licensing/certification beyond what an admin has
 *   explicitly recorded.
 * - Profiles never expose personal email, phone or address; `links` and
 *   `contactPreference` are the only contact surfaces and are optional.
 */

const log = logger.child("instructors:applications");

export type InstructorResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT"; message: string };

export const APPLICATION_STATUSES: InstructorApplicationStatus[] = [
  "DRAFT", "SUBMITTED", "UNDER_REVIEW", "MORE_INFORMATION_REQUIRED", "APPROVED", "REJECTED", "WITHDRAWN",
];

const FINAL_STATUSES = new Set(["APPROVED", "REJECTED", "WITHDRAWN"]);

export interface ApplicationInput {
  fullName: string;
  displayName: string;
  biography: string;
  forexExperience: string;
  expertise: string;
  qualifications: string;
  certifications?: string | null;
  teachingYears?: number | null;
  portfolioUrl?: string | null;
  websiteUrl?: string | null;
  sampleUrl?: string | null;
  availability?: string | null;
}

function validateApplicationInput(input: ApplicationInput): string | null {
  if (input.fullName.trim().length < 3 || input.fullName.trim().length > 120) return "Full name must be 3-120 characters.";
  if (input.displayName.trim().length < 2 || input.displayName.trim().length > 60) return "Display name must be 2-60 characters.";
  if (input.biography.trim().length < 50 || input.biography.trim().length > 4000) return "Professional biography must be 50-4000 characters.";
  if (input.forexExperience.trim().length < 20) return "Describe your Forex teaching experience (at least 20 characters).";
  if (input.expertise.trim().length < 3) return "Areas of expertise are required.";
  if (input.qualifications.trim().length < 3) return "Educational qualifications are required.";
  if (input.teachingYears !== null && input.teachingYears !== undefined && (!Number.isInteger(input.teachingYears) || input.teachingYears < 0 || input.teachingYears > 60)) return "Teaching years must be 0-60.";
  for (const [key, value] of [["portfolio", input.portfolioUrl], ["website", input.websiteUrl], ["sample", input.sampleUrl]] as const) {
    if (value && !/^https:\/\/[^\s]{4,200}$/.test(value)) return `${key} URL must be a valid https URL.`;
  }
  return null;
}

/** Creates or updates the actor's application while it is editable. */
export async function saveApplication(
  actor: SessionUser,
  input: ApplicationInput,
  options: { submit?: boolean; documents?: Prisma.InputJsonValue } = {},
): Promise<InstructorResult<{ id: string; status: InstructorApplicationStatus }>> {
  const error = validateApplicationInput(input);
  if (error) return { ok: false, code: "VALIDATION", message: error };
  const existing = await db.instructorApplication.findFirst({ where: { userId: actor.id }, orderBy: { updatedAt: "desc" } });
  if (existing && FINAL_STATUSES.has(existing.status)) {
    return { ok: false, code: "CONFLICT", message: "This application has a final decision. Submit a new request via support." };
  }
  if (existing && existing.status !== "DRAFT" && !options.submit) {
    return { ok: false, code: "CONFLICT", message: "A submitted application is under review — only an admin can request changes." };
  }
  const data = {
    fullName: input.fullName.trim(),
    displayName: input.displayName.trim(),
    biography: input.biography.trim(),
    forexExperience: input.forexExperience.trim(),
    expertise: input.expertise.trim(),
    qualifications: input.qualifications.trim(),
    certifications: input.certifications?.trim() || null,
    teachingYears: input.teachingYears ?? null,
    portfolioUrl: input.portfolioUrl ?? null,
    websiteUrl: input.websiteUrl ?? null,
    sampleUrl: input.sampleUrl ?? null,
    availability: input.availability?.trim() || null,
    ...(options.documents ? { documents: options.documents } : {}),
  };
  const application = existing
    ? await db.instructorApplication.update({ where: { id: existing.id }, data: { ...data, ...(options.submit ? { status: "SUBMITTED", submittedAt: new Date() } : {}) }, select: { id: true, status: true } })
    : await db.instructorApplication.create({
        data: { userId: actor.id, ...data, ...(options.submit ? { status: "SUBMITTED", submittedAt: new Date() } : {}) },
        select: { id: true, status: true },
      });
  if (options.submit) {
    await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "instructors.application.submit", targetType: "instructorApplication", targetId: application.id });
    await notifyAdminsApplicationSubmitted(actor, application.id).catch((notifyError) => log.warn("submit notification failed", { error: String(notifyError) }));
  }
  return { ok: true, data: application };
}

async function notifyAdminsApplicationSubmitted(actor: SessionUser, applicationId: string): Promise<void> {
  const admins = await db.user.findMany({ where: { role: { in: ["ADMIN", "SUPER_ADMIN"] } }, select: { id: true }, take: 20 });
  for (const admin of admins) {
    await createNotification({
      userId: admin.id,
      type: "ANNOUNCEMENT",
      title: "Instructor application submitted",
      message: `${actor.name ?? actor.email} submitted an instructor application for review.`,
      actionUrl: `/admin/instructors/applications`,
    });
  }
  void applicationId;
}

export async function withdrawApplication(actor: SessionUser, applicationId: string): Promise<InstructorResult<{ id: string }>> {
  const application = await db.instructorApplication.findFirst({ where: { id: applicationId, userId: actor.id }, select: { id: true, status: true } });
  if (!application) return { ok: false, code: "NOT_FOUND", message: "Application not found." };
  if (FINAL_STATUSES.has(application.status)) return { ok: false, code: "CONFLICT", message: "This application already has a final decision." };
  await db.instructorApplication.update({ where: { id: application.id }, data: { status: "WITHDRAWN" }, select: { id: true } });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "instructors.application.withdraw", targetType: "instructorApplication", targetId: application.id });
  return { ok: true, data: { id: application.id } };
}

export async function myApplication(userId: string): Promise<{ id: string; status: InstructorApplicationStatus; reviewNotes: string | null; requestedInfo: string | null; decidedAt: Date | null; updatedAt: Date } | null> {
  const application = await db.instructorApplication.findFirst({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    select: { id: true, status: true, reviewNotes: true, requestedInfo: true, decidedAt: true, updatedAt: true },
  });
  return application;
}

/** Admin review transition with a full state machine + audit + notification. */
const ALLOWED_TRANSITIONS: Record<string, InstructorApplicationStatus[]> = {
  DRAFT: ["WITHDRAWN"],
  SUBMITTED: ["UNDER_REVIEW", "APPROVED", "REJECTED", "MORE_INFORMATION_REQUIRED"],
  UNDER_REVIEW: ["APPROVED", "REJECTED", "MORE_INFORMATION_REQUIRED"],
  MORE_INFORMATION_REQUIRED: ["UNDER_REVIEW", "REJECTED"],
  APPROVED: [],
  REJECTED: [],
  WITHDRAWN: [],
};

export async function reviewApplication(
  actor: SessionUser,
  input: { applicationId: string; action: "start_review" | "request_info" | "approve" | "reject"; note?: string },
): Promise<InstructorResult<{ status: InstructorApplicationStatus }>> {
  if (!hasPermission(actor, "instructors:manage")) return { ok: false, code: "FORBIDDEN", message: "Instructor management required." };
  const application = await db.instructorApplication.findUnique({
    where: { id: input.applicationId },
    include: { user: { select: { id: true, email: true } } },
  });
  if (!application) return { ok: false, code: "NOT_FOUND", message: "Application not found." };
  if (application.userId === actor.id) {
    await writeAudit({
      actorId: actor.id, actorEmail: actor.email,
      action: "instructors.application.selfDecisionDenied", targetType: "instructorApplication", targetId: application.id,
      metadata: { attempted: input.action },
    });
    return { ok: false, code: "FORBIDDEN", message: "You cannot decide your own application." };
  }
  const target: InstructorApplicationStatus =
    input.action === "start_review" ? "UNDER_REVIEW"
    : input.action === "request_info" ? "MORE_INFORMATION_REQUIRED"
    : input.action === "approve" ? "APPROVED"
    : "REJECTED";
  if (!(ALLOWED_TRANSITIONS[application.status] ?? []).includes(target)) {
    return { ok: false, code: "CONFLICT", message: `Cannot move a ${application.status.toLowerCase().replaceAll("_", " ")} application to ${target.toLowerCase().replaceAll("_", " ")}.` };
  }
  if (target === "REJECTED" && (input.note ?? "").trim().length < 10) return { ok: false, code: "VALIDATION", message: "A rejection reason (at least 10 characters) is required." };
  if (target === "MORE_INFORMATION_REQUIRED" && (input.note ?? "").trim().length < 5) return { ok: false, code: "VALIDATION", message: "Describe what information is required." };

  await db.$transaction(async (tx) => {
    await tx.instructorApplication.update({
      where: { id: application.id },
      data: {
        status: target,
        ...(input.note ? { decisionReason: input.note.trim(), requestedInfo: target === "MORE_INFORMATION_REQUIRED" ? input.note.trim() : application.requestedInfo } : {}),
        decidedById: target === "APPROVED" || target === "REJECTED" ? actor.id : application.decidedById,
        decidedAt: target === "APPROVED" || target === "REJECTED" ? new Date() : application.decidedAt,
      },
      select: { id: true },
    });
    if (target === "APPROVED") {
      // Provision the instructor identity: role + draft profile.
      await tx.user.update({ where: { id: application.userId }, data: { role: "INSTRUCTOR" }, select: { id: true } });
      const slug = await uniqueInstructorSlug(tx, application.displayName);
      await tx.instructorProfile.upsert({
        where: { userId: application.userId },
        create: {
          userId: application.userId,
          slug,
          headline: `${application.displayName} — Forex educator`,
          biography: application.biography,
          expertise: application.expertise.split(/[,;]/).map((part) => part.trim()).filter((part) => part.length > 0).slice(0, 8),
          teachingSubjects: application.expertise.split(/[,;]/).map((part) => part.trim()).filter((part) => part.length > 0).slice(0, 8),
          experienceNote: application.forexExperience.slice(0, 2000),
          qualifications: application.qualifications.split(/[,;]/).map((part) => part.trim()).filter((part) => part.length > 0).slice(0, 10),
          certifications: (application.certifications ?? "").split(/[,;]/).map((part) => part.trim()).filter((part) => part.length > 0).slice(0, 10),
          links: {
            portfolio: application.portfolioUrl,
            website: application.websiteUrl,
            sample: application.sampleUrl,
          },
          avatarUrl: null,
          visibility: "PUBLIC",
        },
        update: {},
        select: { id: true },
      });
    }
  });

  await writeAudit({
    actorId: actor.id, actorEmail: actor.email,
    action: `instructors.application.${input.action}`, targetType: "instructorApplication", targetId: application.id,
    metadata: { from: application.status, to: target, applicantId: application.userId },
  });
  await createNotification({
    userId: application.userId,
    type: "ANNOUNCEMENT",
    title: "Instructor application update",
    message:
      target === "APPROVED" ? "Your instructor application was approved — your profile is ready to publish."
      : target === "REJECTED" ? `Your instructor application was not approved. Reason: ${input.note?.trim()}`
      : target === "MORE_INFORMATION_REQUIRED" ? `The academy requested more information on your application: ${input.note?.trim()}`
      : "Your instructor application is now under review.",
    actionUrl: target === "APPROVED" ? "/instructor/profile" : "/dashboard/teaching/apply",
  }).catch((notifyError) => log.warn("review notification failed", { error: String(notifyError) }));
  return { ok: true, data: { status: target } };
}

async function uniqueInstructorSlug(tx: Prisma.TransactionClient, displayName: string): Promise<string> {
  const base = slugify(displayName).slice(0, 40) || "instructor";
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
    const clash = await tx.instructorProfile.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!clash) return candidate;
  }
  return `${base}-${Date.now()}`;
}

// --- Profiles ----------------------------------------------------------------

export async function updateMyInstructorProfile(
  actor: SessionUser,
  input: { headline?: string; biography?: string; expertise?: string[]; teachingSubjects?: string[]; experienceNote?: string; links?: { portfolio?: string | null; website?: string | null; sample?: string | null }; contactPreference?: string; avatarUrl?: string | null },
): Promise<InstructorResult<{ id: string }>> {
  const profile = await db.instructorProfile.findUnique({ where: { userId: actor.id }, select: { id: true, status: true } });
  if (!profile) return { ok: false, code: "NOT_FOUND", message: "No instructor profile — your application must be approved first." };
  if (input.biography !== undefined && (input.biography.trim().length < 50 || input.biography.trim().length > 4000)) {
    return { ok: false, code: "VALIDATION", message: "Biography must be 50-4000 characters." };
  }
  for (const url of [input.links?.portfolio, input.links?.website, input.links?.sample]) {
    if (url && !/^https:\/\/[^\s]{4,200}$/.test(url)) return { ok: false, code: "VALIDATION", message: "Links must be valid https URLs." };
  }
  await db.instructorProfile.update({
    where: { id: profile.id },
    data: {
      ...(input.headline !== undefined ? { headline: input.headline.trim().slice(0, 120) || null } : {}),
      ...(input.biography !== undefined ? { biography: input.biography.trim() } : {}),
      ...(input.expertise !== undefined ? { expertise: input.expertise.map((part) => part.trim().slice(0, 60)).filter(Boolean).slice(0, 8) } : {}),
      ...(input.teachingSubjects !== undefined ? { teachingSubjects: input.teachingSubjects.map((part) => part.trim().slice(0, 60)).filter(Boolean).slice(0, 8) } : {}),
      ...(input.experienceNote !== undefined ? { experienceNote: input.experienceNote.trim().slice(0, 2000) || null } : {}),
      ...(input.links !== undefined ? { links: input.links } : {}),
      ...(input.contactPreference !== undefined ? { contactPreference: ["NONE", "PLATFORM_MESSAGES", "EXTERNAL_LINK"].includes(input.contactPreference) ? input.contactPreference : "NONE" } : {}),
      ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl } : {}),
    },
    select: { id: true },
  });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "instructors.profile.update", targetType: "instructorProfile", targetId: profile.id });
  return { ok: true, data: { id: profile.id } };
}

/** Publish/unpublish/archive — instructors control visibility; admins too. */
export async function setInstructorProfileStatus(
  actor: SessionUser,
  profileId: string,
  status: InstructorProfileStatus,
  viaAdmin = false,
): Promise<InstructorResult<{ id: string }>> {
  const profile = await db.instructorProfile.findUnique({ where: { id: profileId }, select: { id: true, userId: true, status: true, biography: true } });
  if (!profile) return { ok: false, code: "NOT_FOUND", message: "Profile not found." };
  if (!viaAdmin) {
    if (profile.userId !== actor.id) return { ok: false, code: "FORBIDDEN", message: "Not your profile." };
    if (status === "ARCHIVED") return { ok: false, code: "FORBIDDEN", message: "Only administrators can archive profiles." };
  } else if (!hasPermission(actor, "instructors:manage")) {
    return { ok: false, code: "FORBIDDEN", message: "Instructor management required." };
  }
  if (status === "PUBLISHED" && profile.biography.trim().length < 50) {
    return { ok: false, code: "VALIDATION", message: "Add a biography (at least 50 characters) before publishing." };
  }
  await db.instructorProfile.update({ where: { id: profile.id }, data: { status }, select: { id: true } });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: `instructors.profile.${status.toLowerCase()}`, targetType: "instructorProfile", targetId: profile.id, metadata: { viaAdmin } });
  return { ok: true, data: { id: profile.id } };
}

/** Admin-only verification grant/revoke — the ONLY path to the badge. */
export async function setVerification(
  actor: SessionUser,
  profileId: string,
  verified: boolean,
  note: string,
): Promise<InstructorResult<{ id: string }>> {
  if (!hasPermission(actor, "instructors:manage")) return { ok: false, code: "FORBIDDEN", message: "Instructor management required." };
  if (note.trim().length < 5) return { ok: false, code: "VALIDATION", message: "A verification note is required." };
  const profile = await db.instructorProfile.findUnique({ where: { id: profileId }, select: { id: true, userId: true } });
  if (!profile) return { ok: false, code: "NOT_FOUND", message: "Profile not found." };
  if (profile.userId === actor.id) {
    await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "instructors.profile.selfVerificationDenied", targetType: "instructorProfile", targetId: profile.id });
    return { ok: false, code: "FORBIDDEN", message: "You cannot verify your own profile." };
  }
  await db.instructorProfile.update({
    where: { id: profile.id },
    data: { verified, verifiedAt: verified ? new Date() : null, verifiedById: verified ? actor.id : null, verificationNote: note.trim() },
    select: { id: true },
  });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: verified ? "instructors.profile.verify" : "instructors.profile.unverify", targetType: "instructorProfile", targetId: profile.id, metadata: { note: note.trim() } });
  return { ok: true, data: { id: profile.id } };
}

/** Public profile view — sanitized (no personal email/phone/address ever). */
export async function getPublicInstructorProfile(slug: string): Promise<InstructorResult<{
  displayName: string;
  slug: string;
  headline: string | null;
  biography: string;
  expertise: string[];
  teachingSubjects: string[];
  qualifications: string[];
  certifications: string[];
  links: { portfolio?: string | null; website?: string | null; sample?: string | null } | null;
  avatarUrl: string | null;
  verified: boolean;
  contactPreference: string;
  courses: { id: string; slug: string; title: string }[];
  feedbackSummary: { average: number; count: number } | null;
}>> {
  const profile = await db.instructorProfile.findUnique({
    where: { slug },
    include: { user: { select: { id: true, name: true, profile: { select: { displayName: true, avatarUrl: true } } } } },
  });
  if (!profile || profile.status !== "PUBLISHED" || profile.visibility === "PRIVATE") {
    return { ok: false, code: "NOT_FOUND", message: "Instructor profile not found." };
  }
  const [courses, feedback] = await Promise.all([
    db.courseInstructor.findMany({
      where: { userId: profile.userId, status: "ACTIVE", course: { status: "PUBLISHED" } },
      include: { course: { select: { id: true, slug: true, title: true } } },
      take: 12,
    }),
    db.instructorFeedback.aggregate({
      where: { instructorId: profile.userId, status: "APPROVED" },
      _avg: { clarity: true, helpfulness: true, organization: true, responsiveness: true },
      _count: { id: true },
    }),
  ]);
  const averages = [feedback._avg.clarity, feedback._avg.helpfulness, feedback._avg.organization, feedback._avg.responsiveness].filter((value): value is number => value !== null);
  const displayName = profile.user.profile?.displayName ?? profile.user.name ?? profile.slug;
  return {
    ok: true,
    data: {
      displayName,
      slug: profile.slug,
      headline: profile.headline,
      biography: profile.biography,
      expertise: profile.expertise,
      teachingSubjects: profile.teachingSubjects,
      qualifications: profile.qualifications,
      certifications: profile.certifications,
      links: (profile.links as { portfolio?: string | null; website?: string | null; sample?: string | null } | null) ?? null,
      avatarUrl: profile.avatarUrl ?? profile.user.profile?.avatarUrl ?? null,
      verified: profile.verified,
      contactPreference: profile.contactPreference,
      courses: courses.map((row) => row.course),
      feedbackSummary: averages.length > 0 && feedback._count.id > 0
        ? { average: Math.round((averages.reduce((sum, value) => sum + value, 0) / averages.length) * 10) / 10, count: feedback._count.id }
        : null,
    },
  };
}

/** Admin instructor list with real counts. */
export async function listInstructorsForAdmin(actor: SessionUser): Promise<InstructorResult<{
  id: string; slug: string; displayName: string; email: string; status: string; verified: boolean; visibility: string; courseCount: number; studentCount: number;
}[]>> {
  if (!hasPermission(actor, "instructors:manage")) return { ok: false, code: "FORBIDDEN", message: "Instructor management required." };
  const profiles = await db.instructorProfile.findMany({
    include: {
      user: { select: { id: true, email: true, name: true, profile: { select: { displayName: true } }, instructorAssignments: { where: { status: "ACTIVE" }, select: { course: { select: { enrollments: { select: { id: true } } } } } } } },
    },
    orderBy: { updatedAt: "desc" },
    take: 100,
  });
  return {
    ok: true,
    data: profiles.map((profile) => ({
      id: profile.id,
      slug: profile.slug,
      displayName: profile.user.profile?.displayName ?? profile.user.name ?? profile.user.email,
      email: profile.user.email,
      status: profile.status,
      verified: profile.verified,
      visibility: profile.visibility,
      courseCount: profile.user.instructorAssignments.length,
      studentCount: profile.user.instructorAssignments.reduce((sum, row) => sum + row.course.enrollments.length, 0),
    })),
  };
}

export async function listApplicationsForAdmin(actor: SessionUser, status?: InstructorApplicationStatus): Promise<InstructorResult<{
  id: string; fullName: string; displayName: string; email: string; status: InstructorApplicationStatus; submittedAt: Date | null; expertise: string; decidedAt: Date | null; decisionReason: string | null; requestedInfo: string | null;
}[]>> {
  if (!hasPermission(actor, "instructors:manage")) return { ok: false, code: "FORBIDDEN", message: "Instructor management required." };
  const applications = await db.instructorApplication.findMany({
    where: status ? { status } : {},
    include: { user: { select: { email: true } } },
    orderBy: { updatedAt: "desc" },
    take: 100,
  });
  return {
    ok: true,
    data: applications.map((application) => ({
      id: application.id,
      fullName: application.fullName,
      displayName: application.displayName,
      email: application.user.email,
      status: application.status,
      submittedAt: application.submittedAt,
      expertise: application.expertise,
      decidedAt: application.decidedAt,
      decisionReason: application.decisionReason,
      requestedInfo: application.requestedInfo,
    })),
  };
}
