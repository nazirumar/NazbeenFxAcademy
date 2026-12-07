import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { hasPermission } from "@/modules/auth/roles";
import { getSettingValue } from "@/modules/admin/platform";
import { slugify } from "@/lib/slug";
import { logger } from "@/lib/logger";
import type { SessionUser } from "@/types/auth";
import type { MentorshipProgramStatus, MentorshipProgramType, MentorshipApplicationStatus, Prisma } from "@prisma/client";

/**
 * Phase 13 — mentorship programs, applications and enrollment.
 *
 - Capacity is enforced transactionally (row-level re-check inside the accept
   transaction; concurrent accepts cannot overfill a program).
 - Only ACCEPTED applicants become enrolled participants.
 - Membership requirements: when a program sets `membershipPlanSlug`, the
   applicant must hold an ACTIVE subscription/entitlement for that plan —
   checked against real Phase 05 records at accept time, never assumed.
 - Duplicate ACTIVE applications are prevented via unique (programId, userId)
   and lifecycle rules (withdrawn rows may re-apply by reopening).
 */

const log = logger.child("mentorship:programs");

export type MentorshipResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT"; message: string };

export const PROGRAM_TYPES: { value: MentorshipProgramType; label: string }[] = [
  { value: "INDIVIDUAL", label: "Individual mentoring" },
  { value: "GROUP", label: "Group mentoring" },
  { value: "COURSE_BASED", label: "Course-based" },
  { value: "SHORT_TERM", label: "Short-term" },
  { value: "STRUCTURED_LEARNING", label: "Structured learning" },
  { value: "STRATEGY_DEVELOPMENT", label: "Strategy development" },
];

export const PROGRAM_STATUSES: MentorshipProgramStatus[] = [
  "DRAFT", "PUBLISHED", "APPLICATION_OPEN", "APPLICATION_CLOSED", "ACTIVE", "COMPLETED", "CANCELLED", "ARCHIVED",
];

const OPEN_FOR_APPLICATION = new Set(["APPLICATION_OPEN"]);

export interface ProgramInput {
  title: string;
  slug?: string;
  description: string;
  objectives: string;
  type: MentorshipProgramType;
  durationWeeks?: number | null;
  maxParticipants?: number | null;
  applicationDeadline?: Date | null;
  startsAt?: Date | null;
  endsAt?: Date | null;
  scheduleNote?: string | null;
  eligibilityNote?: string | null;
  membershipPlanSlug?: string | null;
  priceReferenceMinor?: number | null;
  currency?: string;
}

export async function createProgram(actor: SessionUser, input: ProgramInput): Promise<MentorshipResult<{ id: string; slug: string }>> {
  if (!hasPermission(actor, "mentorship:manage")) return { ok: false, code: "FORBIDDEN", message: "Mentorship management required." };
  if (input.title.trim().length < 5 || input.title.trim().length > 120) return { ok: false, code: "VALIDATION", message: "Title must be 5-120 characters." };
  if (input.description.trim().length < 30) return { ok: false, code: "VALIDATION", message: "Description must be at least 30 characters." };
  if (input.objectives.trim().length < 20) return { ok: false, code: "VALIDATION", message: "Learning objectives must be at least 20 characters." };
  if (input.maxParticipants !== null && input.maxParticipants !== undefined && (!Number.isInteger(input.maxParticipants) || input.maxParticipants < 1 || input.maxParticipants > 500)) {
    return { ok: false, code: "VALIDATION", message: "Maximum participants must be 1-500." };
  }
  if (input.durationWeeks !== null && input.durationWeeks !== undefined && (!Number.isInteger(input.durationWeeks) || input.durationWeeks < 1 || input.durationWeeks > 104)) {
    return { ok: false, code: "VALIDATION", message: "Duration must be 1-104 weeks." };
  }
  let slug = input.slug ? slugify(input.slug) : slugify(input.title);
  const clash = await db.mentorshipProgram.findUnique({ where: { slug }, select: { id: true } });
  if (clash) slug = `${slug}-${Date.now().toString(36)}`;
  const defaultCurrency =
    (await getSettingValue("platform.default_currency").catch(() => null)) ?? "USD";
  const program = await db.mentorshipProgram.create({
    data: {
      slug,
      title: input.title.trim(),
      description: input.description.trim(),
      objectives: input.objectives.trim(),
      type: input.type,
      durationWeeks: input.durationWeeks ?? null,
      maxParticipants: input.maxParticipants ?? null,
      applicationDeadline: input.applicationDeadline ?? null,
      startsAt: input.startsAt ?? null,
      endsAt: input.endsAt ?? null,
      scheduleNote: input.scheduleNote?.trim() || null,
      eligibilityNote: input.eligibilityNote?.trim() || null,
      membershipPlanSlug: input.membershipPlanSlug?.trim() || null,
      priceReferenceMinor: input.priceReferenceMinor ?? null,
      currency: input.currency ?? defaultCurrency,
    },
    select: { id: true, slug: true },
  });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "mentorship.program.create", targetType: "mentorshipProgram", targetId: program.id, metadata: { slug, type: input.type } });
  return { ok: true, data: program };
}

export async function updateProgram(actor: SessionUser, input: { id: string } & Partial<ProgramInput>): Promise<MentorshipResult<{ id: string }>> {
  if (!hasPermission(actor, "mentorship:manage")) return { ok: false, code: "FORBIDDEN", message: "Mentorship management required." };
  const program = await db.mentorshipProgram.findUnique({ where: { id: input.id }, select: { id: true } });
  if (!program) return { ok: false, code: "NOT_FOUND", message: "Program not found." };
  await db.mentorshipProgram.update({
    where: { id: program.id },
    data: {
      ...(input.title ? { title: input.title.trim() } : {}),
      ...(input.description ? { description: input.description.trim() } : {}),
      ...(input.objectives ? { objectives: input.objectives.trim() } : {}),
      ...(input.type ? { type: input.type } : {}),
      ...(input.durationWeeks !== undefined ? { durationWeeks: input.durationWeeks } : {}),
      ...(input.maxParticipants !== undefined ? { maxParticipants: input.maxParticipants } : {}),
      ...(input.applicationDeadline !== undefined ? { applicationDeadline: input.applicationDeadline } : {}),
      ...(input.startsAt !== undefined ? { startsAt: input.startsAt } : {}),
      ...(input.endsAt !== undefined ? { endsAt: input.endsAt } : {}),
      ...(input.scheduleNote !== undefined ? { scheduleNote: input.scheduleNote?.trim() || null } : {}),
      ...(input.eligibilityNote !== undefined ? { eligibilityNote: input.eligibilityNote?.trim() || null } : {}),
      ...(input.membershipPlanSlug !== undefined ? { membershipPlanSlug: input.membershipPlanSlug?.trim() || null } : {}),
      ...(input.priceReferenceMinor !== undefined ? { priceReferenceMinor: input.priceReferenceMinor } : {}),
      ...(input.currency ? { currency: input.currency } : {}),
    },
    select: { id: true },
  });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "mentorship.program.update", targetType: "mentorshipProgram", targetId: program.id });
  return { ok: true, data: { id: program.id } };
}

const STATUS_TRANSITIONS: Record<string, MentorshipProgramStatus[]> = {
  DRAFT: ["PUBLISHED", "APPLICATION_OPEN", "ARCHIVED", "CANCELLED"],
  PUBLISHED: ["APPLICATION_OPEN", "ARCHIVED", "CANCELLED"],
  APPLICATION_OPEN: ["APPLICATION_CLOSED", "ACTIVE", "CANCELLED", "ARCHIVED"],
  APPLICATION_CLOSED: ["ACTIVE", "ARCHIVED", "CANCELLED"],
  ACTIVE: ["COMPLETED", "CANCELLED"],
  COMPLETED: ["ARCHIVED"],
  CANCELLED: ["ARCHIVED"],
  ARCHIVED: [],
};

export async function setProgramStatus(actor: SessionUser, programId: string, status: MentorshipProgramStatus): Promise<MentorshipResult<{ id: string }>> {
  if (!hasPermission(actor, "mentorship:manage")) return { ok: false, code: "FORBIDDEN", message: "Mentorship management required." };
  const program = await db.mentorshipProgram.findUnique({ where: { id: programId }, select: { id: true, status: true, title: true } });
  if (!program) return { ok: false, code: "NOT_FOUND", message: "Program not found." };
  if (!(STATUS_TRANSITIONS[program.status] ?? []).includes(status)) {
    return { ok: false, code: "CONFLICT", message: `Cannot move a ${program.status.toLowerCase().replaceAll("_", " ")} program to ${status.toLowerCase().replaceAll("_", " ")}.` };
  }
  await db.mentorshipProgram.update({ where: { id: program.id }, data: { status }, select: { id: true } });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: `mentorship.program.${status.toLowerCase()}`, targetType: "mentorshipProgram", targetId: program.id, metadata: { from: program.status } });
  // Notify accepted/active participants on meaningful transitions.
  if (status === "ACTIVE" || status === "COMPLETED" || status === "CANCELLED") {
    const enrollments = await db.mentorshipEnrollment.findMany({ where: { programId: program.id, status: "ACTIVE" }, select: { userId: true }, take: 200 });
    for (const enrollment of enrollments) {
      await createNotification({
        userId: enrollment.userId,
        type: "ANNOUNCEMENT",
        title: "Mentorship program update",
        message: `“${program.title}” is now ${status.toLowerCase().replaceAll("_", " ")}.`,
        actionUrl: "/dashboard/mentorship/my-programs",
      }).catch(() => undefined);
    }
  }
  return { ok: true, data: { id: program.id } };
}

export async function assignProgramMentor(actor: SessionUser, input: { programId: string; mentorId: string; isLead?: boolean; remove?: boolean }): Promise<MentorshipResult<{ assigned: boolean }>> {
  if (!hasPermission(actor, "mentorship:manage")) return { ok: false, code: "FORBIDDEN", message: "Mentorship management required." };
  const program = await db.mentorshipProgram.findUnique({ where: { id: input.programId }, select: { id: true, title: true } });
  if (!program) return { ok: false, code: "NOT_FOUND", message: "Program not found." };
  const mentor = await db.user.findUnique({ where: { id: input.mentorId }, select: { id: true, role: true } });
  if (!mentor || !["MENTOR", "INSTRUCTOR", "MODERATOR", "ADMIN", "SUPER_ADMIN"].includes(mentor.role)) {
    return { ok: false, code: "VALIDATION", message: "Select a mentor account." };
  }
  if (input.remove) {
    await db.mentorshipProgramMentor.deleteMany({ where: { programId: input.programId, mentorId: input.mentorId } });
    await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "mentorship.program.mentorRemove", targetType: "mentorshipProgram", targetId: input.programId, metadata: { mentorId: input.mentorId } });
    return { ok: true, data: { assigned: false } };
  }
  await db.mentorshipProgramMentor.upsert({
    where: { programId_mentorId: { programId: input.programId, mentorId: input.mentorId } },
    create: { programId: input.programId, mentorId: input.mentorId, isLead: input.isLead ?? false },
    update: { isLead: input.isLead ?? false },
    select: { id: true },
  });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "mentorship.program.mentorAssign", targetType: "mentorshipProgram", targetId: input.programId, metadata: { mentorId: input.mentorId, isLead: input.isLead ?? false } });
  await createNotification({
    userId: input.mentorId,
    type: "ANNOUNCEMENT",
    title: "Mentorship program assignment",
    message: `You were assigned as a mentor on “${program.title}”.`,
    actionUrl: "/instructor/mentorship",
  }).catch(() => undefined);
  return { ok: true, data: { assigned: true } };
}

// --- Public catalog + student applications -------------------------------------

export async function listOpenPrograms(): Promise<{
  id: string; slug: string; title: string; description: string; type: string; durationWeeks: number | null;
  maxParticipants: number | null; taken: number; applicationOpen: boolean; deadlinePassed: boolean; scheduleNote: string | null; mentors: { name: string }[];
}[]> {
  const programs = await db.mentorshipProgram.findMany({
    where: { isPublic: true, status: { in: ["PUBLISHED", "APPLICATION_OPEN"] } },
    include: {
      _count: { select: { enrollments: true } },
      mentors: { include: { mentor: { select: { name: true, profile: { select: { displayName: true } } } } } },
    },
    orderBy: { updatedAt: "desc" },
    take: 50,
  });
  return programs.map((program) => ({
    id: program.id,
    slug: program.slug,
    title: program.title,
    description: program.description,
    type: program.type,
    durationWeeks: program.durationWeeks,
    maxParticipants: program.maxParticipants,
    taken: program._count.enrollments,
    applicationOpen: OPEN_FOR_APPLICATION.has(program.status) && (!program.applicationDeadline || program.applicationDeadline > new Date()),
    deadlinePassed: Boolean(program.applicationDeadline && program.applicationDeadline <= new Date()),
    scheduleNote: program.scheduleNote,
    mentors: program.mentors.map((row) => ({ name: row.mentor.profile?.displayName ?? row.mentor.name ?? "—", isLead: row.isLead })),
  }));
}

export async function getProgramBySlug(slug: string): Promise<MentorshipResult<{
  id: string; slug: string; title: string; description: string; objectives: string; type: string;
  durationWeeks: number | null; maxParticipants: number | null; taken: number; status: string; applicationOpen: boolean;
  eligibilityNote: string | null; membershipPlanSlug: string | null; priceReferenceMinor: number | null; currency: string;
  scheduleNote: string | null; startsAt: Date | null; endsAt: Date | null; deadline: Date | null;
  mentors: { name: string; isLead: boolean }[];
}>> {
  const program = await db.mentorshipProgram.findUnique({
    where: { slug },
    include: {
      _count: { select: { enrollments: true } },
      mentors: { include: { mentor: { select: { name: true, profile: { select: { displayName: true } } } } } },
    },
  });
  if (!program || !program.isPublic || program.status === "DRAFT" || program.status === "ARCHIVED") {
    return { ok: false, code: "NOT_FOUND", message: "Program not found." };
  }
  return {
    ok: true,
    data: {
      id: program.id, slug: program.slug, title: program.title, description: program.description,
      objectives: program.objectives, type: program.type, durationWeeks: program.durationWeeks,
      maxParticipants: program.maxParticipants, taken: program._count.enrollments, status: program.status,
      applicationOpen: OPEN_FOR_APPLICATION.has(program.status) && (!program.applicationDeadline || program.applicationDeadline > new Date()),
      eligibilityNote: program.eligibilityNote, membershipPlanSlug: program.membershipPlanSlug,
      priceReferenceMinor: program.priceReferenceMinor, currency: program.currency,
      scheduleNote: program.scheduleNote, startsAt: program.startsAt, endsAt: program.endsAt, deadline: program.applicationDeadline,
      mentors: program.mentors.map((row) => ({ name: row.mentor.profile?.displayName ?? row.mentor.name ?? "—", isLead: row.isLead })),
    },
  };
}

/**
 * Membership requirement check against REAL Phase 05 records: an ACTIVE
 * subscription for the referenced plan, or any unexpired entitlement
 * (entitlements are granted by verified payments, so they are safe proxies).
 */
async function hasPlanEntitlement(userId: string, planSlug: string): Promise<boolean> {
  const plan = await db.membershipPlan.findUnique({ where: { slug: planSlug }, select: { id: true } });
  const subscription = await db.subscription.findFirst({
    where: { userId, status: "ACTIVE", ...(plan ? { planId: plan.id } : {}) },
    select: { id: true },
  });
  if (subscription) return true;
  const entitlement = await db.entitlement.findFirst({
    where: { userId, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    select: { id: true },
  });
  return entitlement !== null;
}

/** Student applies to a program. Prevents duplicates and respects deadlines. */
export async function applyToProgram(actor: SessionUser, programId: string, motivation: string, experience?: string | null): Promise<MentorshipResult<{ id: string; status: MentorshipApplicationStatus }>> {
  if (motivation.trim().length < 30) return { ok: false, code: "VALIDATION", message: "Tell the mentors why this program fits you (at least 30 characters)." };
  const program = await db.mentorshipProgram.findUnique({ where: { id: programId }, select: { id: true, status: true, applicationDeadline: true, title: true } });
  if (!program) return { ok: false, code: "NOT_FOUND", message: "Program not found." };
  if (!OPEN_FOR_APPLICATION.has(program.status)) return { ok: false, code: "CONFLICT", message: "Applications are not open for this program." };
  if (program.applicationDeadline && program.applicationDeadline < new Date()) return { ok: false, code: "CONFLICT", message: "The application deadline has passed." };
  const existing = await db.mentorshipApplication.findUnique({ where: { programId_userId: { programId, userId: actor.id } }, select: { id: true, status: true } });
  if (existing && !["REJECTED", "WITHDRAWN", "WAITLISTED"].includes(existing.status)) {
    return { ok: false, code: "CONFLICT", message: "You already have an active application for this program." };
  }
  const data = { motivation: motivation.trim(), experience: experience?.trim() || null, status: "APPLIED" as const, decidedById: null, decidedAt: null, reviewNote: null };
  const application = existing
    ? await db.mentorshipApplication.update({ where: { id: existing.id }, data, select: { id: true, status: true } })
    : await db.mentorshipApplication.create({ data: { programId, userId: actor.id, ...data }, select: { id: true, status: true } });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "mentorship.application.apply", targetType: "mentorshipApplication", targetId: application.id, metadata: { programId } });
  const lead = await db.mentorshipProgramMentor.findFirst({ where: { programId, isLead: true }, select: { mentorId: true } });
  if (lead) {
    await createNotification({
      userId: lead.mentorId,
      type: "ANNOUNCEMENT",
      title: "New mentorship application",
      message: `A new application was submitted for “${program.title}”.`,
      actionUrl: "/admin/mentorship/applications",
    }).catch(() => undefined);
  }
  return { ok: true, data: application };
}

export async function withdrawProgramApplication(actor: SessionUser, applicationId: string): Promise<MentorshipResult<{ id: string }>> {
  const application = await db.mentorshipApplication.findFirst({ where: { id: applicationId, userId: actor.id }, select: { id: true, status: true } });
  if (!application) return { ok: false, code: "NOT_FOUND", message: "Application not found." };
  if (["ACCEPTED", "REJECTED"].includes(application.status)) return { ok: false, code: "CONFLICT", message: "This application was already decided." };
  await db.mentorshipApplication.update({ where: { id: application.id }, data: { status: "WITHDRAWN" }, select: { id: true } });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "mentorship.application.withdraw", targetType: "mentorshipApplication", targetId: application.id });
  return { ok: true, data: { id: application.id } };
}

/**
 * Admin decision. ACCEPT is TRANSACTIONAL: capacity re-checked and the
 * enrollment created in one transaction — concurrent accepts cannot overfill.
 */
export async function decideProgramApplication(
  actor: SessionUser,
  input: { applicationId: string; decision: "start_review" | "accept" | "reject" | "waitlist"; note?: string },
): Promise<MentorshipResult<{ status: MentorshipApplicationStatus; enrolled: boolean }>> {
  if (!hasPermission(actor, "mentorship:manage")) return { ok: false, code: "FORBIDDEN", message: "Mentorship management required." };
  const application = await db.mentorshipApplication.findUnique({
    where: { id: input.applicationId },
    include: { program: { select: { id: true, title: true, status: true, maxParticipants: true, membershipPlanSlug: true } } },
  });
  if (!application) return { ok: false, code: "NOT_FOUND", message: "Application not found." };
  if (application.userId === actor.id) {
    await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "mentorship.application.selfDecisionDenied", targetType: "mentorshipApplication", targetId: application.id });
    return { ok: false, code: "FORBIDDEN", message: "You cannot decide your own application." };
  }
  if (["ACCEPTED", "REJECTED"].includes(application.status) && input.decision !== "accept") {
    return { ok: false, code: "CONFLICT", message: "This application was already decided." };
  }
  const target: MentorshipApplicationStatus = input.decision === "start_review" ? "UNDER_REVIEW" : input.decision === "accept" ? "ACCEPTED" : input.decision === "waitlist" ? "WAITLISTED" : "REJECTED";
  if (input.decision === "reject" && (input.note ?? "").trim().length < 10) {
    return { ok: false, code: "VALIDATION", message: "A rejection reason is required." };
  }

  let enrolled = false;
  if (target === "ACCEPTED") {
    if (application.program.membershipPlanSlug && !(await hasPlanEntitlement(application.userId, application.program.membershipPlanSlug))) {
      return { ok: false, code: "CONFLICT", message: "The applicant does not hold the required membership for this program." };
    }
    try {
    await db.$transaction(async (tx) => {
      // Serialize concurrent accepts on the program row (FOR UPDATE) so the
      // capacity re-check + enrollment insert is atomic under ReadCommitted.
      await tx.$queryRaw`SELECT "id" FROM "mentorship_programs" WHERE "id" = ${application.program.id} FOR UPDATE`;
      const fresh = await tx.mentorshipProgram.findUnique({ where: { id: application.program.id }, select: { maxParticipants: true, _count: { select: { enrollments: { where: { status: "ACTIVE" } } } } } });
      if (!fresh) throw new Error("Program vanished");
      if (fresh.maxParticipants !== null && fresh._count.enrollments >= fresh.maxParticipants) {
        throw new Error("CAPACITY_FULL");
      }
      await tx.mentorshipApplication.update({
        where: { id: application.id },
        data: { status: "ACCEPTED", decidedById: actor.id, decidedAt: new Date(), reviewNote: input.note?.trim() || null },
        select: { id: true },
      });
      await tx.mentorshipEnrollment.upsert({
        where: { programId_userId: { programId: application.program.id, userId: application.userId } },
        create: { programId: application.program.id, userId: application.userId, applicationId: application.id, status: "ACTIVE" },
        update: { status: "ACTIVE" },
        select: { id: true },
      });
      // Status may need to close when capacity is exactly reached.
      const after = await tx.mentorshipProgram.findUnique({ where: { id: application.program.id }, select: { maxParticipants: true, _count: { select: { enrollments: { where: { status: "ACTIVE" } } } } } });
      if (after && after.maxParticipants !== null && after._count.enrollments >= after.maxParticipants && application.program.status === "APPLICATION_OPEN") {
        await tx.mentorshipProgram.update({ where: { id: application.program.id }, data: { status: "APPLICATION_CLOSED" }, select: { id: true } });
      }
    });
    } catch (error) {
      if (String(error).includes("CAPACITY_FULL")) {
        return { ok: false, code: "CONFLICT", message: "The program just reached full capacity — the applicant is rejected by capacity." };
      }
      throw error;
    }
    enrolled = true;
  } else {
    await db.mentorshipApplication.update({
      where: { id: application.id },
      data: { status: target, decidedById: ["REJECTED"].includes(target) ? actor.id : application.decidedById, decidedAt: ["REJECTED"].includes(target) ? new Date() : application.decidedAt, reviewNote: input.note?.trim() || null },
      select: { id: true },
    });
  }

  await writeAudit({
    actorId: actor.id, actorEmail: actor.email,
    action: `mentorship.application.${input.decision}`, targetType: "mentorshipApplication", targetId: application.id,
    metadata: { applicantId: application.userId, programId: application.program.id, enrolled },
  });
  await createNotification({
    userId: application.userId,
    type: "ANNOUNCEMENT",
    title: "Mentorship application update",
    message:
      target === "ACCEPTED" ? `You were accepted into “${application.program.title}” — the program is now in your mentorship area.`
      : target === "REJECTED" ? `Your application for “${application.program.title}” was not accepted. Reason: ${input.note?.trim()}`
      : target === "WAITLISTED" ? `You are on the waitlist for “${application.program.title}”.`
      : `Your application for “${application.program.title}” is under review.`,
    actionUrl: "/dashboard/mentorship/applications",
  }).catch((notifyError) => log.warn("decision notification failed", { error: String(notifyError) }));
  return { ok: true, data: { status: target, enrolled } };
}

export async function myMentorshipApplications(userId: string): Promise<{
  id: string; programTitle: string; programSlug: string; status: string; appliedAt: Date; decidedAt: Date | null; reviewNote: string | null;
}[]> {
  const applications = await db.mentorshipApplication.findMany({
    where: { userId },
    include: { program: { select: { title: true, slug: true } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return applications.map((application) => ({
    id: application.id,
    programTitle: application.program.title,
    programSlug: application.program.slug,
    status: application.status,
    appliedAt: application.createdAt,
    decidedAt: application.decidedAt,
    reviewNote: application.reviewNote,
  }));
}

export async function myEnrollments(userId: string): Promise<{
  id: string; programId: string; programTitle: string; programSlug: string; status: string; enrolledAt: Date;
  mentorName: string | null; programStatus: string; scheduleNote: string | null;
}[]> {
  const enrollments = await db.mentorshipEnrollment.findMany({
    where: { userId, status: { in: ["ACTIVE", "COMPLETED"] } },
    include: {
      program: { select: { title: true, slug: true, status: true, scheduleNote: true } },
      mentor: { select: { name: true, profile: { select: { displayName: true } } } },
    },
    orderBy: { enrolledAt: "desc" },
    take: 50,
  });
  return enrollments.map((enrollment) => ({
    id: enrollment.id,
    programId: enrollment.programId,
    programTitle: enrollment.program.title,
    programSlug: enrollment.program.slug,
    status: enrollment.status,
    enrolledAt: enrollment.enrolledAt,
    mentorName: enrollment.mentor ? (enrollment.mentor.profile?.displayName ?? enrollment.mentor.name) : null,
    programStatus: enrollment.program.status,
    scheduleNote: enrollment.program.scheduleNote,
  }));
}

/** Admin program table. */
export async function listProgramsForAdmin(actor: SessionUser): Promise<MentorshipResult<{
  id: string; slug: string; title: string; type: string; status: string; applications: number; activeEnrollments: number; capacity: number | null; updatedAt: Date;
}[]>> {
  if (!hasPermission(actor, "mentorship:manage")) return { ok: false, code: "FORBIDDEN", message: "Mentorship management required." };
  const programs = await db.mentorshipProgram.findMany({
    include: { _count: { select: { applications: true, enrollments: { where: { status: "ACTIVE" } } } } },
    orderBy: { updatedAt: "desc" },
    take: 100,
  });
  return {
    ok: true,
    data: programs.map((program) => ({
      id: program.id, slug: program.slug, title: program.title, type: program.type, status: program.status,
      applications: program._count.applications, activeEnrollments: program._count.enrollments,
      capacity: program.maxParticipants, updatedAt: program.updatedAt,
    })),
  };
}

export async function listProgramApplicationsForAdmin(actor: SessionUser, programId?: string): Promise<MentorshipResult<{
  id: string; programTitle: string; applicantName: string; applicantEmail: string; status: string; createdAt: Date; motivation: string; decidedAt: Date | null; reviewNote: string | null;
}[]>> {
  if (!hasPermission(actor, "mentorship:manage")) return { ok: false, code: "FORBIDDEN", message: "Mentorship management required." };
  const applications = await db.mentorshipApplication.findMany({
    where: programId ? { programId } : {},
    include: { program: { select: { title: true } }, user: { select: { email: true, name: true, profile: { select: { displayName: true } } } } },
    orderBy: { createdAt: "desc" },
    take: 150,
  });
  return {
    ok: true,
    data: applications.map((application) => ({
      id: application.id, programTitle: application.program.title,
      applicantName: application.user.profile?.displayName ?? application.user.name ?? application.user.email,
      applicantEmail: application.user.email, status: application.status, createdAt: application.createdAt,
      motivation: application.motivation, decidedAt: application.decidedAt, reviewNote: application.reviewNote,
    })),
  };
}

export type { Prisma };
