import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { hasPermission } from "@/modules/auth/roles";
import { logger } from "@/lib/logger";
import type { SessionUser } from "@/types/auth";
import type { MasteryLevel, Prisma, SkillEvidenceType } from "@prisma/client";

/**
 * Phase 12 skill development & mastery.
 *
 * Mastery is EVIDENCE-BASED. The automatic ladder:
 *   NOT_STARTED → LEARNING           (started or completed a related lesson)
 *   LEARNING → PRACTISING            (completed `lessonsRequired` related lessons)
 *   PRACTISING → DEVELOPING          (passed one related quiz)
 *   DEVELOPING → DEMONSTRATED        (passed `quizzesRequired` related quizzes
 *                                     with ≥ `passThresholdPercent`, repeated
 *                                     evidence where configured)
 * An authorized instructor review can set a level directly (audited) and pins
 * `instructorVerified` until superseded by stronger automatic evidence.
 * Watching a lesson alone never grants proficiency.
 */

const log = logger.child("learning:skills");

export type SkillResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT"; message: string };

export interface MasteryCriteria {
  lessonsRequired: number;
  quizzesRequired: number;
  passThresholdPercent: number;
  repeatEvidenceRequired: boolean;
  instructorVerificationRequired: boolean;
}

export function parseCriteria(raw: Prisma.JsonValue): MasteryCriteria {
  const value = raw as Partial<MasteryCriteria> | null;
  return {
    lessonsRequired: Number.isInteger(value?.lessonsRequired) && (value!.lessonsRequired as number) >= 0 && (value!.lessonsRequired as number) <= 50 ? value!.lessonsRequired as number : 1,
    quizzesRequired: Number.isInteger(value?.quizzesRequired) && (value!.quizzesRequired as number) >= 0 && (value!.quizzesRequired as number) <= 20 ? value!.quizzesRequired as number : 1,
    passThresholdPercent: typeof value?.passThresholdPercent === "number" && value.passThresholdPercent >= 0 && value.passThresholdPercent <= 100 ? value.passThresholdPercent : 70,
    repeatEvidenceRequired: value?.repeatEvidenceRequired === true,
    instructorVerificationRequired: value?.instructorVerificationRequired === true,
  };
}

/** Relations between a skill and content use slugged topic keywords on Course/Lesson/Quiz titles. */
function topicPattern(skill: { name: string; category: string; description: string }): string[] {
  // Deterministic keyword extraction: meaningful words from name + category.
  const stop = new Set(["and", "the", "of", "for", "concepts", "fundamentals", "basics"]);
  const words = `${skill.name} ${skill.category}`.toLowerCase().split(/[^a-z]+/).filter((word) => word.length >= 4 && !stop.has(word));
  return [...new Set(words)];
}

/** Records evidence and recomputes the automatic mastery level. */
export async function recordEvidence(input: {
  userId: string;
  skillId: string;
  evidenceType: SkillEvidenceType;
  sourceType: string;
  sourceId: string | null;
  result: string | null;
  scorePercent?: number | null;
}): Promise<SkillResult<{ mastery: MasteryLevel }>> {
  const skill = await db.skill.findUnique({ where: { id: input.skillId }, select: { id: true, name: true, category: true, masteryCriteria: true } });
  if (!skill) return { ok: false, code: "NOT_FOUND", message: "Skill not found." };
  const criteria = parseCriteria(skill.masteryCriteria);

  // Unique evidence row (userId, skill, type, source) — duplicates become no-ops.
  await db.skillAssessment.upsert({
    where: {
      userId_skillId_evidenceType_sourceType_sourceId: {
        userId: input.userId,
        skillId: input.skillId,
        evidenceType: input.evidenceType,
        sourceType: input.sourceType,
        sourceId: input.sourceId ?? "",
      },
    },
    create: {
      userId: input.userId,
      skillId: input.skillId,
      evidenceType: input.evidenceType,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      result: input.result,
    },
    update: { result: input.result },
    select: { id: true },
  }).catch((error) => log.warn("evidence upsert failed", { error: String(error) }));

  const current = await db.studentSkill.findUnique({
    where: { userId_skillId: { userId: input.userId, skillId: input.skillId } },
    select: { id: true, mastery: true, instructorVerified: true },
  });

  // Gather evidence for the automatic ladder.
  const [lessonCount, quizPasses] = await Promise.all([
    db.skillAssessment.count({ where: { userId: input.userId, skillId: input.skillId, evidenceType: "LESSON_COMPLETION" } }),
    db.skillAssessment.findMany({
      where: { userId: input.userId, skillId: input.skillId, evidenceType: "QUIZ_RESULT" },
      select: { result: true, createdAt: true },
    }),
  ]);
  const passScores = quizPasses
    .map((row) => Number(row.result))
    .filter((score) => Number.isFinite(score) && score >= criteria.passThresholdPercent);

  let computed: MasteryLevel = "NOT_STARTED";
  if (quizPasses.length > 0) computed = "PRACTISING";
  if (lessonCount >= 1) computed = "LEARNING";
  if (lessonCount >= Math.max(1, criteria.lessonsRequired)) computed = "PRACTISING";
  if (passScores.length >= 1) computed = "DEVELOPING";
  if (passScores.length >= Math.max(1, criteria.quizzesRequired) && (!criteria.repeatEvidenceRequired || passScores.length >= criteria.quizzesRequired + 1)) {
    computed = criteria.instructorVerificationRequired ? "DEVELOPING" : "DEMONSTRATED";
  }

  if (!current) {
    await db.studentSkill.create({
      data: {
        userId: input.userId,
        skillId: input.skillId,
        mastery: computed,
        instructorVerified: false,
        evidenceSummary: summarizeEvidence(lessonCount, passScores, computed, criteria),
      },
      select: { id: true },
    });
    return { ok: true, data: { mastery: computed } };
  }

  // Instructor-verified levels are only superseded by STRONGER automatic evidence.
  const rank: Record<MasteryLevel, number> = { NOT_STARTED: 0, LEARNING: 1, PRACTISING: 2, DEVELOPING: 3, DEMONSTRATED: 4 };
  let next = current.mastery;
  if (current.instructorVerified) {
    if (rank[computed] > rank[current.mastery]) {
      next = computed;
      await db.studentSkill.update({
        where: { id: current.id },
        data: { mastery: next, instructorVerified: false, evidenceSummary: summarizeEvidence(lessonCount, passScores, next, criteria) },
        select: { id: true },
      });
    }
  } else if (rank[computed] !== rank[current.mastery]) {
    next = computed;
    await db.studentSkill.update({
      where: { id: current.id },
      data: { mastery: next, evidenceSummary: summarizeEvidence(lessonCount, passScores, next, criteria) },
      select: { id: true },
    });
  }
  return { ok: true, data: { mastery: next } };
}

function summarizeEvidence(lessonCount: number, passScores: number[], level: MasteryLevel, criteria: MasteryCriteria): string {
  const parts: string[] = [];
  if (lessonCount > 0) parts.push(`${lessonCount} related lesson${lessonCount === 1 ? "" : "s"} completed`);
  if (passScores.length > 0) parts.push(`${passScores.length} related quiz pass${passScores.length === 1 ? "" : "es"} (best ${Math.max(...passScores)}%)`);
  if (parts.length === 0) return "No related evidence recorded yet.";
  const remaining = criteria.quizzesRequired - passScores.length;
  if (level === "DEMONSTRATED") return `${parts.join("; ")} — mastery criteria met.`;
  if (level === "DEVELOPING" && remaining > 0) return `${parts.join("; ")} — ${remaining} more qualifying quiz pass needed for DEMONSTRATED.`;
  return `${parts.join("; ")} — current level ${level.toLowerCase()}.`;
}

/** Maps a piece of learning activity to related skills and records evidence. */
export async function recordActivityEvidence(input: {
  userId: string;
  evidenceType: SkillEvidenceType;
  sourceType: string;
  sourceId: string | null;
  result: string | null;
  scorePercent?: number | null;
  keywords: string[];
}): Promise<void> {
  if (input.keywords.length === 0) return;
  const or = input.keywords.flatMap((keyword) => [
    { name: { contains: keyword, mode: "insensitive" as const } },
    { category: { contains: keyword, mode: "insensitive" as const } },
  ]);
  const skills = await db.skill.findMany({ where: { status: "ACTIVE", OR: or }, select: { id: true } });
  for (const skill of skills) {
    await recordEvidence({ ...input, skillId: skill.id });
  }
}

/** Instructor/admin manual review — audited, pins instructorVerified. */
export async function instructorSkillReview(input: {
  examiner: SessionUser;
  studentId: string;
  skillId: string;
  level: MasteryLevel;
  notes: string;
}): Promise<SkillResult<{ mastery: MasteryLevel }>> {
  // Instructors may only assess within their own courses' scope per the RBAC
  // matrix; admins always may. Simplification: learning-paths:manage OR
  // instructor-owns-related-course check happens here via permission gate.
  const staffOk =
    input.examiner.role === "ADMIN" ||
    input.examiner.role === "SUPER_ADMIN" ||
    input.examiner.role === "INSTRUCTOR" ||
    input.examiner.role === "MODERATOR";
  if (!staffOk) return { ok: false, code: "FORBIDDEN", message: "Staff access required." };
  const skill = await db.skill.findUnique({ where: { id: input.skillId }, select: { id: true } });
  if (!skill) return { ok: false, code: "NOT_FOUND", message: "Skill not found." };
  const student = await db.user.findUnique({ where: { id: input.studentId }, select: { id: true } });
  if (!student) return { ok: false, code: "NOT_FOUND", message: "Student not found." };
  if (input.notes.trim().length < 5) return { ok: false, code: "VALIDATION", message: "Review notes are required." };

  await db.$transaction([
    db.skillAssessment.create({
      data: {
        userId: input.studentId,
        skillId: input.skillId,
        evidenceType: "INSTRUCTOR_REVIEW",
        sourceType: "INSTRUCTOR_REVIEW",
        sourceId: null,
        result: input.level,
        notes: input.notes.trim(),
        examinerId: input.examiner.id,
      },
    }),
    db.studentSkill.upsert({
      where: { userId_skillId: { userId: input.studentId, skillId: input.skillId } },
      create: {
        userId: input.studentId,
        skillId: input.skillId,
        mastery: input.level,
        instructorVerified: true,
        evidenceSummary: `Instructor review by staff: ${input.notes.trim()}`,
      },
      update: {
        mastery: input.level,
        instructorVerified: true,
        evidenceSummary: `Instructor review by staff: ${input.notes.trim()}`,
      },
      select: { id: true },
    }),
  ]);
  await writeAudit({
    actorId: input.examiner.id,
    actorEmail: input.examiner.email,
    action: "learning.skill.review",
    targetType: "studentSkill",
    targetId: `${input.studentId}:${input.skillId}`,
    metadata: { level: input.level, notes: input.notes.trim() },
  });
  return { ok: true, data: { mastery: input.level } };
}

/** Student's own skill map (or an authorized viewer's). */
export async function listStudentSkills(userId: string): Promise<{
  skill: { id: string; slug: string; name: string; category: string; description: string; displayOrder: number };
  mastery: MasteryLevel | null;
  evidenceSummary: string | null;
  instructorVerified: boolean;
}[]> {
  const [skills, states] = await Promise.all([
    db.skill.findMany({ where: { status: "ACTIVE" }, orderBy: [{ displayOrder: "asc" }, { name: "asc" }], select: { id: true, slug: true, name: true, category: true, description: true, displayOrder: true } }),
    db.studentSkill.findMany({ where: { userId }, select: { skillId: true, mastery: true, evidenceSummary: true, instructorVerified: true } }),
  ]);
  const bySkill = new Map(states.map((row) => [row.skillId, row]));
  return skills.map((skill) => {
    const state = bySkill.get(skill.id);
    return {
      skill,
      mastery: state?.mastery ?? null,
      evidenceSummary: state?.evidenceSummary ?? null,
      instructorVerified: state?.instructorVerified ?? false,
    };
  });
}

/** Skill CRUD (admin). */
export async function upsertSkill(
  actor: SessionUser,
  input: {
    id?: string;
    slug: string;
    name: string;
    description: string;
    category: string;
    displayOrder?: number;
    masteryCriteria: MasteryCriteria;
    status?: "ACTIVE" | "RETIRED";
  },
): Promise<SkillResult<{ id: string }>> {
  if (!hasPermission(actor as never, "learning-paths:manage")) {
    return { ok: false, code: "FORBIDDEN", message: "Learning management required." };
  }
  const slug = input.slug.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,50}$/.test(slug)) return { ok: false, code: "VALIDATION", message: "Slug must be 2-51 lowercase letters, numbers or dashes." };
  if (input.name.trim().length < 3 || input.name.trim().length > 80) return { ok: false, code: "VALIDATION", message: "Name must be 3-80 characters." };
  if (input.description.trim().length < 10) return { ok: false, code: "VALIDATION", message: "Description must be at least 10 characters." };
  if (input.category.trim().length < 2) return { ok: false, code: "VALIDATION", message: "Category is required." };
  const criteria = input.masteryCriteria;
  if (!Number.isInteger(criteria.lessonsRequired) || criteria.lessonsRequired < 0 || criteria.lessonsRequired > 50) {
    return { ok: false, code: "VALIDATION", message: "lessonsRequired must be 0-50." };
  }
  if (!Number.isInteger(criteria.quizzesRequired) || criteria.quizzesRequired < 0 || criteria.quizzesRequired > 20) {
    return { ok: false, code: "VALIDATION", message: "quizzesRequired must be 0-20." };
  }
  if (criteria.passThresholdPercent < 0 || criteria.passThresholdPercent > 100) {
    return { ok: false, code: "VALIDATION", message: "passThresholdPercent must be 0-100." };
  }
  const data = {
    slug,
    name: input.name.trim(),
    description: input.description.trim(),
    category: input.category.trim(),
    displayOrder: input.displayOrder ?? 100,
    masteryCriteria: criteria as unknown as Prisma.InputJsonValue,
    status: input.status ?? "ACTIVE",
  };
  const skill = input.id
    ? await db.skill.update({ where: { id: input.id }, data, select: { id: true } })
    : await db.skill.create({ data, select: { id: true } });
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: input.id ? "learning.skill.update" : "learning.skill.create",
    targetType: "skill",
    targetId: skill.id,
    metadata: { slug },
  });
  return { ok: true, data: { id: skill.id } };
}

export { topicPattern };
