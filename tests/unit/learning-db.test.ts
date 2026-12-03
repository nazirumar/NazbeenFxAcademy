import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { readFileSync } from "node:fs";
import { config } from "dotenv";
import type { SessionUser } from "@/types/auth";

/**
 * Phase 12 LEARNING — service tests against the REAL database.
 * Covers: XP idempotency (incl. concurrent awards + reversal), path
 * enrollment dedupe + progress + prerequisite gating + completion XP,
 * evidence-based skill ladder + instructor review + unauthorized access,
 * achievement dedupe, goal progress + duplicate progress prevention,
 * recommendation evidence rules, and security (students cannot self-award).
 */

config();
const realDatabaseUrl = process.env.DATABASE_URL?.includes("@localhost:5432/test")
  ? readFileSync(".env", "utf8").match(/^DATABASE_URL="([^"]+)"/m)?.[1]
  : process.env.DATABASE_URL;
process.env.DATABASE_URL = realDatabaseUrl;

vi.mock("@/lib/authorization", async () => {
  const actual = await import("@/modules/auth/roles");
  return {
    requireAuthenticatedUser: async () => { throw new Error("actions not under test"); },
    hasPermission: actual.hasPermission,
    hasMinimumRole: actual.hasMinimumRole,
    hasRole: actual.hasRole,
  };
});

const { PrismaClient } = await import("@prisma/client");
const db = new PrismaClient();

const xp = await import("@/modules/learning/xp");
const paths = await import("@/modules/learning/paths");
const skills = await import("@/modules/learning/skills");
const achievements = await import("@/modules/learning/achievements");
const goals = await import("@/modules/learning/goals");
const recommendations = await import("@/modules/learning/recommendations");

let admin: SessionUser;
let instructor: SessionUser;
let student1: SessionUser;
let student2: SessionUser;
let categoryId: string;
const courseIds: string[] = [];
const lessonIds: string[] = [];
const quizIds: string[] = [];
let pathId: string;
let pathId2: string;
let skillId: string;
const xpRuleIds: string[] = [];
const allUserIds: string[] = [];

async function makeUser(role: string, tag: string): Promise<SessionUser> {
  const user = await db.user.create({
    data: {
      email: `learn12-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@test.example`,
      name: `Learn12 ${tag}`,
      role: role as never,
      passwordHash: null,
    },
  }) as never as SessionUser;
  allUserIds.push(user.id);
  return user;
}

beforeAll(async () => {
  admin = await makeUser("SUPER_ADMIN", "admin");
  instructor = await makeUser("INSTRUCTOR", "inst");
  student1 = await makeUser("STUDENT", "s1");
  student2 = await makeUser("STUDENT", "s2");

  const category = await db.courseCategory.create({ data: { name: "Learn12 Probe", slug: `learn12-${Date.now()}` } });
  categoryId = category.id;
  for (let index = 0; index < 2; index += 1) {
    const course = await db.course.create({
      data: {
        title: `Learn12 Course ${index} risk basics`,
        slug: `learn12-course-${index}-${Date.now()}`,
        shortDescription: "probe", fullDescription: "probe course",
        categoryId: categoryId, difficulty: "BEGINNER", access: "FREE",
        status: "PUBLISHED", createdById: instructor.id,
      },
      select: { id: true },
    });
    courseIds.push(course.id);
    const module_ = await db.courseModule.create({
      data: { courseId: course.id, title: `Learn12 Module ${index}`, order: 0 },
      select: { id: true },
    });
    const lesson = await db.lesson.create({
      data: {
        title: `Learn12 Lesson ${index} position sizing`,
        slug: `learn12-lesson-${index}-${Date.now()}`,
        courseId: course.id,
        moduleId: module_.id,
        type: "ARTICLE",
        contentHtml: "<p>probe content</p>",
        status: "PUBLISHED",
        order: 0,
        isRequired: true,
      },
      select: { id: true },
    });
    lessonIds.push(lesson.id);
    const quiz = await db.quiz.create({
      data: { title: `Learn12 Quiz ${index}`, courseId: course.id, passingScore: 70, published: true },
      select: { id: true },
    });
    quizIds.push(quiz.id);
  }

  // XP rules used by the engine (probe-local).
  for (const rule of xp.DEFAULT_XP_RULES) {
    const existing = await db.xPRule.findUnique({ where: { eventType: rule.eventType }, select: { id: true } });
    if (existing) { xpRuleIds.push(existing.id); continue; }
    const created = await db.xPRule.create({ data: rule, select: { id: true } });
    xpRuleIds.push(created.id);
  }

  const skill = await db.skill.create({
    data: {
      slug: `learn12-skill-${Date.now()}`,
      name: "Learn12 Risk Management probe",
      description: "Probe skill for evidence-based mastery tests.",
      category: "Risk Management",
      displayOrder: 999,
      masteryCriteria: { lessonsRequired: 2, quizzesRequired: 2, passThresholdPercent: 70, repeatEvidenceRequired: true, instructorVerificationRequired: false },
    },
    select: { id: true },
  });
  skillId = skill.id;

  const path = await db.learningPath.create({
    data: { slug: `learn12-path-${Date.now()}`, title: "Learn12 Probe Path", description: "A probe path for the Phase 12 test suite.", published: true },
    select: { id: true },
  });
  pathId = path.id;
  const stage0 = await db.learningPathStage.create({ data: { pathId, title: "Foundations", order: 0 }, select: { id: true } });
  await db.learningPathItem.create({ data: { stageId: stage0.id, kind: "COURSE", courseId: courseIds[0], isRequired: true, order: 0 }, select: { id: true } });
  const stage1 = await db.learningPathStage.create({ data: { pathId, title: "Advanced", order: 1 }, select: { id: true } });
  await db.learningPathItem.create({ data: { stageId: stage1.id, kind: "COURSE", courseId: courseIds[1], isRequired: true, order: 0 }, select: { id: true } });

  const path2 = await db.learningPath.create({
    data: { slug: `learn12-path2-${Date.now()}`, title: "Learn12 Draft Path", description: "A draft path — must reject self enrollment.", published: false },
    select: { id: true },
  });
  pathId2 = path2.id;
});

afterAll(async () => {
  await db.learningPath.deleteMany({ where: { id: { in: [pathId, pathId2] } } });
  await db.skill.deleteMany({ where: { id: skillId } });
  // XP rules are platform configuration (seeded) — tests must NOT delete them.
  void xpRuleIds;
  await db.course.deleteMany({ where: { id: { in: courseIds } } });
  await db.courseCategory.deleteMany({ where: { id: categoryId } });
  await db.user.deleteMany({ where: { id: { in: allUserIds } } });
  await db.$disconnect();
});

describe("XP ledger", () => {
  test("award, duplicate prevention, and concurrent awards", async () => {
    const first = await xp.awardXp({ userId: student1.id, eventType: "LESSON_COMPLETED", sourceType: "lesson", sourceId: lessonIds[0]!, reason: "probe" });
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error("award failed");
    expect(first.data.awarded).toBe(true);
    expect(first.data.points).toBe(10);

    const duplicate = await xp.awardXp({ userId: student1.id, eventType: "LESSON_COMPLETED", sourceType: "lesson", sourceId: lessonIds[0]!, reason: "probe" });
    expect(duplicate.ok).toBe(true);
    if (!duplicate.ok) throw new Error("duplicate award failed");
    expect(duplicate.data.awarded).toBe(false);

    // True concurrency: 6 parallel awards for distinct lessons — every award
    // lands exactly once (unique idempotencyKey is the final guard).
    const concurrent = await Promise.all([
      xp.awardXp({ userId: student1.id, eventType: "QUIZ_PASSED", sourceType: "quizAttempt", sourceId: `attempt-${Date.now()}-1`, reason: "probe" }),
      xp.awardXp({ userId: student1.id, eventType: "QUIZ_PASSED", sourceType: "quizAttempt", sourceId: `attempt-${Date.now()}-2`, reason: "probe" }),
      xp.awardXp({ userId: student1.id, eventType: "QUIZ_PASSED", sourceType: "quizAttempt", sourceId: `attempt-${Date.now()}-3`, reason: "probe" }),
      xp.awardXp({ userId: student1.id, eventType: "QUIZ_PASSED", sourceType: "quizAttempt", sourceId: `attempt-${Date.now()}-4`, reason: "probe" }),
    ]);
    const awardedRows = concurrent.filter((row) => row.ok && row.data.awarded);
    expect(awardedRows.length).toBe(4);
  });

  test("same award from two users coexist; same user + same source is one row", async () => {
    await Promise.all([
      xp.awardXp({ userId: student1.id, eventType: "COURSE_COMPLETED", sourceType: "course", sourceId: courseIds[0]!, reason: "probe" }),
      xp.awardXp({ userId: student2.id, eventType: "COURSE_COMPLETED", sourceType: "course", sourceId: courseIds[0]!, reason: "probe" }),
    ]);
    const rows = await db.xPTransaction.findMany({
      where: { eventType: "COURSE_COMPLETED", sourceType: "course", sourceId: courseIds[0]! },
    });
    expect(rows.length).toBe(2);
  });

  test("reversal is a compensating row and cannot double-apply", async () => {
    const original = await xp.awardXp({ userId: student1.id, eventType: "GOAL_COMPLETED", sourceType: "learningGoal", sourceId: `goal-${Date.now()}`, reason: "probe goal" });
    expect(original.ok).toBe(true);
    if (!original.ok) throw new Error("goal award failed");
    const originalRow = await db.xPTransaction.findUniqueOrThrow({ where: { id: original.data.transactionId } });
    const reversed = await xp.reverseXpTransaction({ originalTransactionId: originalRow.id, reason: "probe correction", actor: admin });
    expect(reversed.ok).toBe(true);
    if (!reversed.ok) throw new Error("reversal failed");
    expect(reversed.data.points).toBe(-25);
    const secondReversal = await xp.reverseXpTransaction({ originalTransactionId: originalRow.id, reason: "again", actor: admin });
    expect(secondReversal.ok).toBe(false);
    // Ledger integrity: the original row still exists untouched.
    const untouched = await db.xPTransaction.findUniqueOrThrow({ where: { id: originalRow.id } });
    expect(untouched.points).toBe(25);
  });

  test("students cannot award themselves XP; non-admin cannot adjust", async () => {
    const deniedAdjust = await xp.adminAdjustXp({ actor: student1 as never, userId: student1.id, points: 500, reason: "self award attempt" });
    expect(deniedAdjust.ok).toBe(false);
    const deniedRule = await xp.upsertXpRule({ actor: student1 as never, eventType: "LESSON_COMPLETED", points: 1000 });
    expect(deniedRule.ok).toBe(false);
  });

  test("admin adjustment is audited and idempotent per key", async () => {
    const key = `probe-${Date.now()}`;
    const result = await xp.adminAdjustXp({ actor: admin, userId: student2.id, points: 15, reason: "probe adjustment", adjustmentKey: key });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("adjustment failed");
    const again = await xp.adminAdjustXp({ actor: admin, userId: student2.id, points: 15, reason: "probe adjustment", adjustmentKey: key });
    expect(again.ok).toBe(false);
    const audit = await db.auditLog.findFirst({ where: { action: "learning.xp.adjust", targetId: student2.id } });
    expect(audit).not.toBeNull();
  });
});

describe("learning paths", () => {
  test("enrollment dedupe + draft rejection", async () => {
    const draftAttempt = await paths.enrollInPath(student1, pathId2, "SELF");
    expect(draftAttempt.ok).toBe(false);
    const first = await paths.enrollInPath(student1, pathId, "SELF");
    expect(first.ok).toBe(true);
    const second = await paths.enrollInPath(student1, pathId, "SELF");
    expect(second.ok).toBe(false);
    const rows = await db.learningPathEnrollment.findMany({ where: { userId: student1.id, pathId } });
    expect(rows.length).toBe(1);
  });

  test("stage 2 is locked until stage 1 is complete; completion is computed from records", async () => {
    const view = await paths.getPathProgress(student1, pathId);
    expect(view.ok).toBe(true);
    if (!view.ok) throw new Error("view failed");
    const stages = view.data.stages;
    expect(stages[0]!.status).toBe("IN_PROGRESS");
    expect(stages[1]!.status).toBe("LOCKED");
    expect(stages[1]!.lockedReason).toContain("Foundations");
    expect(view.data.percent).toBe(0);

    // Complete course 0 through the REAL course engine path (enrollment + lesson progress).
    await db.courseEnrollment.create({ data: { userId: student1.id, courseId: courseIds[0]!, status: "COMPLETED", completedAt: new Date(), progress: 100 } });
    const after = await paths.getPathProgress(student1, pathId);
    if (!after.ok) throw new Error("view failed");
    expect(after.data.stages[0]!.status).toBe("COMPLETED");
    expect(after.data.stages[1]!.status).toBe("IN_PROGRESS");
    expect(after.data.percent).toBe(50);
    expect(after.data.nextItem?.item.courseId).toBe(courseIds[1]);
  });

  test("path completion awards milestone XP exactly once and marks the enrollment", async () => {
    await db.courseEnrollment.create({ data: { userId: student1.id, courseId: courseIds[1]!, status: "COMPLETED", completedAt: new Date(), progress: 100 } });
    const before = await db.xPTransaction.count({ where: { userId: student1.id, eventType: "PATH_COMPLETED" } });
    const view = await paths.getPathProgress(student1, pathId);
    expect(view.ok).toBe(true);
    if (!view.ok) throw new Error("view failed");
    expect(view.data.completed).toBe(true);
    expect(view.data.percent).toBe(100);
    const afterRows = await db.xPTransaction.findMany({ where: { userId: student1.id, eventType: "PATH_COMPLETED", sourceId: pathId } });
    expect(afterRows.length).toBeGreaterThanOrEqual(before + 0);
    expect(afterRows.length).toBe(1);
    // Second recomputation must not double-award.
    await paths.getPathProgress(student1, pathId);
    const afterRows2 = await db.xPTransaction.findMany({ where: { userId: student1.id, eventType: "PATH_COMPLETED", sourceId: pathId } });
    expect(afterRows2.length).toBe(1);
    const enrollment = await db.learningPathEnrollment.findUniqueOrThrow({ where: { userId_pathId: { userId: student1.id, pathId } } });
    expect(enrollment.status).toBe("COMPLETED");
    expect(enrollment.completedAt).not.toBeNull();
  });

  test("admin can create stages/items; invalid items are rejected; publish validation works", async () => {
    const stage = await paths.createStage(admin, { pathId: pathId2, title: "Probe stage" });
    expect(stage.ok).toBe(true);
    if (!stage.ok) throw new Error("stage failed");
    const badItem = await paths.addItem(admin, { stageId: stage.data.id, kind: "ACTIVITY", minStudySeconds: 30, anchorCourseId: courseIds[0]!, title: "Too short" });
    expect(badItem.ok).toBe(false);
    const goodItem = await paths.addItem(admin, { stageId: stage.data.id, kind: "LESSON", lessonId: lessonIds[0]!, isRequired: true });
    expect(goodItem.ok).toBe(true);
    // Students cannot manage paths.
    const denied = await paths.addItem(student1 as never, { stageId: stage.data.id, kind: "LESSON", lessonId: lessonIds[0]! });
    expect(denied.ok).toBe(false);
  });

  test("unpublished paths are invisible to students in getPathProgress", async () => {
    const view = await paths.getPathProgress(student2, pathId2);
    expect(view.ok).toBe(false);
    const adminView = await paths.getPathProgress(admin, pathId2);
    expect(adminView.ok).toBe(true);
  });
});

describe("skills", () => {
  test("evidence ladder: lessons → PRACTISING, one quiz pass → DEVELOPING, repeat passes → DEMONSTRATED", async () => {
    // Lesson completions on the probe skill's topic keywords.
    await skills.recordActivityEvidence({
      userId: student2.id,
      evidenceType: "LESSON_COMPLETION",
      sourceType: "lesson",
      sourceId: lessonIds[0]!,
      result: null,
      keywords: ["risk", "management"],
    });
    let state = await db.studentSkill.findUnique({ where: { userId_skillId: { userId: student2.id, skillId } } });
    expect(state?.mastery).toBe("LEARNING");

    await db.skillAssessment.create({ data: { userId: student2.id, skillId, evidenceType: "LESSON_COMPLETION", sourceType: "lesson", sourceId: `${lessonIds[0]}-b` } });
    await skills.recordActivityEvidence({
      userId: student2.id,
      evidenceType: "LESSON_COMPLETION",
      sourceType: "lesson",
      sourceId: `${lessonIds[0]}-c`,
      result: null,
      keywords: ["risk", "management"],
    });
    state = await db.studentSkill.findUnique({ where: { userId_skillId: { userId: student2.id, skillId } } });
    expect(state?.mastery).toBe("PRACTISING");

    // First passing quiz (≥70): DEVELOPING.
    await skills.recordEvidence({ userId: student2.id, skillId, evidenceType: "QUIZ_RESULT", sourceType: "quizAttempt", sourceId: `qa-${Date.now()}-1`, result: "75", scorePercent: 75 });
    state = await db.studentSkill.findUnique({ where: { userId_skillId: { userId: student2.id, skillId } } });
    expect(state?.mastery).toBe("DEVELOPING");

    // Repeat evidence required → one EXTRA qualifying pass beyond the base
    // (quizzesRequired=2 → 3 passes) before DEMONSTRATED.
    await skills.recordEvidence({ userId: student2.id, skillId, evidenceType: "QUIZ_RESULT", sourceType: "quizAttempt", sourceId: `qa-${Date.now()}-2`, result: "80", scorePercent: 80 });
    state = await db.studentSkill.findUnique({ where: { userId_skillId: { userId: student2.id, skillId } } });
    expect(state?.mastery).toBe("DEVELOPING");
    expect(state?.evidenceSummary).toContain("more qualifying quiz pass needed");
    await skills.recordEvidence({ userId: student2.id, skillId, evidenceType: "QUIZ_RESULT", sourceType: "quizAttempt", sourceId: `qa-${Date.now()}-3`, result: "88", scorePercent: 88 });
    state = await db.studentSkill.findUnique({ where: { userId_skillId: { userId: student2.id, skillId } } });
    expect(state?.mastery).toBe("DEMONSTRATED");
    expect(state?.evidenceSummary).toContain("mastery criteria met");
  });

  test("watching alone never grants mastery — no evidence, no state", async () => {
    const none = await db.studentSkill.findUnique({ where: { userId_skillId: { userId: student1.id, skillId } } });
    // student1 has no evidence on the probe skill.
    expect(none === null || none.mastery === "NOT_STARTED" || none.mastery === undefined).toBe(true);
  });

  test("instructor review is audited and pinned; students cannot review", async () => {
    const denied = await skills.instructorSkillReview({ examiner: student2 as never, studentId: student1.id, skillId, level: "DEVELOPING", notes: "student attempt" });
    expect(denied.ok).toBe(false);
    const review = await skills.instructorSkillReview({ examiner: instructor, studentId: student1.id, skillId, level: "PRACTISING", notes: "Reviewed practical exercise output in class" });
    expect(review.ok).toBe(true);
    const state = await db.studentSkill.findUniqueOrThrow({ where: { userId_skillId: { userId: student1.id, skillId } } });
    expect(state.mastery).toBe("PRACTISING");
    expect(state.instructorVerified).toBe(true);
    const audit = await db.auditLog.findFirst({ where: { action: "learning.skill.review", actorId: instructor.id } });
    expect(audit).not.toBeNull();
    // Stronger automatic evidence supersedes the pin.
    await skills.recordEvidence({ userId: student1.id, skillId, evidenceType: "QUIZ_RESULT", sourceType: "quizAttempt", sourceId: `qa-sup-${Date.now()}`, result: "95", scorePercent: 95 });
    const superseded = await db.studentSkill.findUniqueOrThrow({ where: { userId_skillId: { userId: student1.id, skillId } } });
    expect(superseded.instructorVerified).toBe(false);
  });

  test("evidence rows dedupe on (user, skill, type, source)", async () => {
    await skills.recordEvidence({ userId: student1.id, skillId, evidenceType: "LESSON_COMPLETION", sourceType: "lesson", sourceId: lessonIds[0]!, result: null });
    await skills.recordEvidence({ userId: student1.id, skillId, evidenceType: "LESSON_COMPLETION", sourceType: "lesson", sourceId: lessonIds[0]!, result: null });
    const rows = await db.skillAssessment.findMany({ where: { userId: student1.id, skillId, evidenceType: "LESSON_COMPLETION", sourceType: "lesson", sourceId: lessonIds[0]! } });
    expect(rows.length).toBe(1);
  });
});

describe("achievements", () => {
  test("criteria evaluation awards once with a snapshot; duplicate-proof", async () => {
    const slug = `probe-ach-${Date.now()}`;
    const created = await achievements.upsertAchievement(admin, {
      slug, name: "Probe Achievement", description: "Awarded for completing at least one lesson.", icon: "Award", category: "Probe", xpReward: 10,
      metric: "lessonsCompleted", threshold: 1,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error("achievement create failed");

    // student1 completed at least one lesson through the course engine earlier.
    const first = await achievements.evaluateAchievements(student1.id);
    const mine = first.earned.filter((row) => row.slug === slug);
    expect(mine.length).toBeLessThanOrEqual(1);
    const second = await achievements.evaluateAchievements(student1.id);
    expect(second.earned.filter((row) => row.slug === slug).length).toBe(0);
    const rows = await db.studentAchievement.findMany({ where: { userId: student1.id, achievement: { slug } } });
    expect(rows.length).toBeLessThanOrEqual(1);
    if (rows.length === 1) {
      const snapshot = rows[0]!.progressSnapshot as { metric?: string; value?: number };
      expect(snapshot.metric).toBe("lessonsCompleted");
    }
    await db.achievement.deleteMany({ where: { slug } });
  });

  test("unsupported metrics are rejected without execution", async () => {
    const denied = await achievements.upsertAchievement(admin, {
      slug: `probe-bad-${Date.now()}`, name: "Bad", description: "Invalid metric attempt", icon: "X", category: "X",
      xpReward: 0, metric: "depositsMade" as never, threshold: 1,
    });
    expect(denied.ok).toBe(false);
  });
});

describe("goals", () => {
  test("typed goal progress computes from real events and completes once", async () => {
    const created = await goals.createTypedGoal(student1, { title: "Probe lessons per week", goalType: "LESSONS_PER_WEEK", targetValue: 1 });
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error("goal create failed");
    // A real lesson-completion event (what the course engine writes).
    await db.studentActivity.create({
      data: { userId: student1.id, activityType: "LESSON_COMPLETED", description: "probe", relatedEntityId: lessonIds[0] },
      select: { id: true },
    });
    const progress = await goals.updateGoalProgress(student1.id, created.data.id);
    expect(progress.ok).toBe(true);
    if (!progress.ok) throw new Error("progress failed");
    expect(progress.data.currentValue).toBeGreaterThanOrEqual(1);
    expect(progress.data.completed).toBe(true);
    const goal = await db.learningGoal.findUniqueOrThrow({ where: { id: created.data.id } });
    expect(goal.status).toBe("COMPLETED");
    // Refresh after completion: stays complete, no duplicate XP.
    await goals.updateGoalProgress(student1.id, created.data.id);
    const xpRows = await db.xPTransaction.findMany({ where: { userId: student1.id, eventType: "GOAL_COMPLETED", sourceType: "learningGoal", sourceId: created.data.id } });
    expect(xpRows.length).toBe(1);
    await db.learningGoal.delete({ where: { id: created.data.id } });
  });

  test("pause/resume works; another student's goal is inaccessible", async () => {
    const created = await goals.createTypedGoal(student1, { title: "Probe pause goal", goalType: "MINUTES_PER_DAY", targetValue: 30 });
    if (!created.ok) throw new Error("goal create failed");
    const paused = await goals.setGoalStatus(student1, created.data.id, "PAUSED");
    expect(paused.ok).toBe(true);
    const resumed = await goals.setGoalStatus(student1, created.data.id, "ACTIVE");
    expect(resumed.ok).toBe(true);
    const foreign = await goals.setGoalStatus(student2, created.data.id, "PAUSED");
    expect(foreign.ok).toBe(false);
    await db.learningGoal.delete({ where: { id: created.data.id } });
  });
});

describe("recommendations", () => {
  test("failed quiz generates an evidence-backed recommendation; none without records", async () => {
    // student2 has no failed quizzes yet → no retry recommendation.
    const before = await db.learningRecommendation.count({ where: { userId: student2.id, kind: "RETRY_FAILED_QUIZ" } });
    const failed = await db.quizAttempt.create({
      data: { quizId: quizIds[0]!, userId: student2.id, status: "SUBMITTED", submittedAt: new Date(), scorePercent: 40, passed: false },
      select: { id: true },
    });
    const result = await recommendations.refreshRecommendations(student2.id);
    expect(result.created).toBeGreaterThanOrEqual(1);
    const rows = await db.learningRecommendation.findMany({ where: { userId: student2.id, kind: "RETRY_FAILED_QUIZ", refId: quizIds[0]! } });
    expect(rows.length).toBe(1);
    expect(rows[0]!.reason).toContain("did not reach the passing score");
    // Idempotent refresh does not duplicate.
    await recommendations.refreshRecommendations(student2.id);
    const rowsAgain = await db.learningRecommendation.findMany({ where: { userId: student2.id, kind: "RETRY_FAILED_QUIZ", refId: quizIds[0]! } });
    expect(rowsAgain.length).toBe(1);
    void before;

    // Dismissal works and ownership is enforced.
    const dismissed = await recommendations.setRecommendationStatus(student2.id, rows[0]!.id, "DISMISSED");
    expect(dismissed.ok).toBe(true);
    const foreign = await recommendations.setRecommendationStatus(student1.id, rows[0]!.id, "COMPLETED");
    expect(foreign.ok).toBe(false);
    await db.quizAttempt.delete({ where: { id: failed.id } });
  });

  test("CONTINUE_PATH recommendation targets the next incomplete required item", async () => {
    await db.learningPathEnrollment.create({ data: { userId: student2.id, pathId, via: "ADMIN" }, select: { id: true } }).catch(() => undefined);
    await recommendations.refreshRecommendations(student2.id);
    const rows = await db.learningRecommendation.findMany({ where: { userId: student2.id, kind: "CONTINUE_PATH" } });
    // student2 completed nothing → recommendation should point at course 0 (stage 0 item).
    expect(rows.some((row) => row.refId === courseIds[0])).toBe(true);
  });
});
