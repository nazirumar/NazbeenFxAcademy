"use server";

import { revalidatePath } from "next/cache";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { fail, ok, type ApiResult } from "@/types/api";
import {
  createPath, updatePath, setPathStatus, createStage, addItem, removeItem, setItemRequired, reorderStages,
} from "@/modules/learning/paths";
import { upsertSkill } from "@/modules/learning/skills";
import { upsertAchievement } from "@/modules/learning/achievements";
import { upsertXpRule } from "@/modules/learning/xp";
import { adminAdjustXp } from "@/modules/learning/xp";
import { instructorSkillReview } from "@/modules/learning/skills";
import type { LearningPathItemKind, MasteryLevel, XpEventType } from "@prisma/client";

/** Phase 12 admin/instructor actions. Every service re-checks RBAC; all
 * privileged changes are audited in the platform audit log. */

export async function upsertPathAction(input: { id?: string; title: string; slug: string; description: string; order?: number }): Promise<ApiResult<{ id: string; slug?: string }>> {
  const admin = await requireAuthenticatedUser("/admin/learning/paths");
  const result = input.id
    ? await updatePath(admin, { id: input.id, title: input.title, slug: input.slug, description: input.description, order: input.order })
    : await createPath(admin, { title: input.title, slug: input.slug, description: input.description, order: input.order });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/learning/paths");
  return ok(result.data);
}

export async function setPathStatusAction(input: { pathId: string; action: "publish" | "archive" }): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/learning/paths");
  const result = await setPathStatus(admin, input.pathId, input.action);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/learning/paths");
  revalidatePath("/dashboard/learning/roadmap");
  return ok(result.data);
}

export async function createStageAction(input: { pathId: string; title: string; description?: string }): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/learning/paths");
  const result = await createStage(admin, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath(`/admin/learning/paths`);
  return ok(result.data);
}

export async function reorderStagesAction(input: { pathId: string; stageIds: string[] }): Promise<ApiResult<{ reordered: number }>> {
  const admin = await requireAuthenticatedUser("/admin/learning/paths");
  const result = await reorderStages(admin, input.pathId, input.stageIds);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/learning/paths");
  return ok(result.data);
}

export async function addItemAction(input: {
  stageId: string;
  kind: LearningPathItemKind;
  courseId?: string | null;
  lessonId?: string | null;
  quizId?: string | null;
  title?: string | null;
  minStudySeconds?: number | null;
  anchorCourseId?: string | null;
  isRequired?: boolean;
  estimatedMinutes?: number | null;
}): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/learning/paths");
  const result = await addItem(admin, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/learning/paths");
  return ok(result.data);
}

export async function removeItemAction(itemId: string): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/learning/paths");
  const result = await removeItem(admin, itemId);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/learning/paths");
  return ok(result.data);
}

export async function setItemRequiredAction(input: { itemId: string; isRequired: boolean }): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/learning/paths");
  const result = await setItemRequired(admin, input.itemId, input.isRequired);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/learning/paths");
  return ok(result.data);
}

export async function upsertSkillAction(input: {
  id?: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  displayOrder?: number;
  status?: "ACTIVE" | "RETIRED";
  lessonsRequired: number;
  quizzesRequired: number;
  passThresholdPercent: number;
  repeatEvidenceRequired: boolean;
  instructorVerificationRequired: boolean;
}): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/learning/skills");
  const result = await upsertSkill(admin, {
    id: input.id,
    slug: input.slug,
    name: input.name,
    description: input.description,
    category: input.category,
    displayOrder: input.displayOrder,
    status: input.status,
    masteryCriteria: {
      lessonsRequired: input.lessonsRequired,
      quizzesRequired: input.quizzesRequired,
      passThresholdPercent: input.passThresholdPercent,
      repeatEvidenceRequired: input.repeatEvidenceRequired,
      instructorVerificationRequired: input.instructorVerificationRequired,
    },
  });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/learning/skills");
  revalidatePath("/dashboard/learning/skills");
  return ok(result.data);
}

export async function instructorSkillReviewAction(input: { studentId: string; skillId: string; level: MasteryLevel; notes: string }): Promise<ApiResult<{ mastery: string }>> {
  const staff = await requireAuthenticatedUser("/instructor/students");
  const result = await instructorSkillReview({ examiner: staff, studentId: input.studentId, skillId: input.skillId, level: input.level, notes: input.notes });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/dashboard/learning/skills");
  return ok({ mastery: result.data.mastery });
}

export async function upsertAchievementAction(input: {
  id?: string;
  slug: string;
  name: string;
  description: string;
  icon: string;
  category: string;
  rarityLabel?: string | null;
  xpReward: number;
  metric: string;
  threshold: number;
  isActive?: boolean;
  isPublished?: boolean;
}): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/learning/achievements");
  const result = await upsertAchievement(admin, input as never);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/learning/achievements");
  revalidatePath("/dashboard/learning/achievements");
  return ok(result.data);
}

export async function upsertXpRuleAction(input: { eventType: XpEventType; points: number; description?: string; enabled?: boolean }): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/learning/xp-rules");
  const result = await upsertXpRule({ actor: admin, ...input });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/learning/xp-rules");
  return ok(result.data);
}

export async function adminAdjustXpAction(input: { userId: string; points: number; reason: string; adjustmentKey?: string }): Promise<ApiResult<{ points: number }>> {
  const admin = await requireAuthenticatedUser("/admin/learning/xp-rules");
  const result = await adminAdjustXp({ actor: admin, userId: input.userId, points: input.points, reason: input.reason, adjustmentKey: input.adjustmentKey });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/learning/xp-rules");
  return ok(result.data);
}
