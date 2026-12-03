-- CreateEnum
CREATE TYPE "LearningPathItemKind" AS ENUM ('COURSE', 'LESSON', 'QUIZ', 'ACTIVITY');

-- CreateEnum
CREATE TYPE "PathEnrollmentVia" AS ENUM ('SELF', 'ADMIN', 'AUTO');

-- CreateEnum
CREATE TYPE "PathEnrollmentStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "SkillStatus" AS ENUM ('ACTIVE', 'RETIRED');

-- CreateEnum
CREATE TYPE "MasteryLevel" AS ENUM ('NOT_STARTED', 'LEARNING', 'PRACTISING', 'DEVELOPING', 'DEMONSTRATED');

-- CreateEnum
CREATE TYPE "SkillEvidenceType" AS ENUM ('QUIZ_RESULT', 'LESSON_COMPLETION', 'INSTRUCTOR_REVIEW');

-- CreateEnum
CREATE TYPE "XpEventType" AS ENUM ('LESSON_COMPLETED', 'QUIZ_PASSED', 'MODULE_COMPLETED', 'COURSE_COMPLETED', 'PATH_STAGE_COMPLETED', 'PATH_COMPLETED', 'GOAL_COMPLETED', 'ACHIEVEMENT_AWARD', 'ADMIN_ADJUSTMENT', 'REVERSAL');

-- CreateEnum
CREATE TYPE "LearningRecommendationKind" AS ENUM ('RETRY_FAILED_QUIZ', 'REVIEW_PREREQUISITE', 'CONTINUE_PATH', 'SKILL_PRACTICE', 'GOAL_SUGGESTION');

-- CreateEnum
CREATE TYPE "LearningRecommendationStatus" AS ENUM ('OPEN', 'DISMISSED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "GoalType" AS ENUM ('STUDY_DAYS_PER_WEEK', 'LESSONS_PER_WEEK', 'MINUTES_PER_DAY', 'COMPLETE_COURSE_BY_DATE', 'COMPLETE_PATH', 'IMPROVE_QUIZ_PERFORMANCE', 'PRACTISE_SKILL');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "GoalStatus" ADD VALUE 'PAUSED';
ALTER TYPE "GoalStatus" ADD VALUE 'CANCELLED';
ALTER TYPE "GoalStatus" ADD VALUE 'EXPIRED';

-- AlterTable
ALTER TABLE "learning_goals" ADD COLUMN     "currentValue" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "goalType" "GoalType",
ADD COLUMN     "refId" TEXT,
ADD COLUMN     "refType" TEXT,
ADD COLUMN     "targetValue" INTEGER;

-- CreateTable
CREATE TABLE "learning_path_stages" (
    "id" TEXT NOT NULL,
    "pathId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "order" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "learning_path_stages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_path_items" (
    "id" TEXT NOT NULL,
    "stageId" TEXT NOT NULL,
    "kind" "LearningPathItemKind" NOT NULL,
    "courseId" TEXT,
    "lessonId" TEXT,
    "quizId" TEXT,
    "title" TEXT,
    "minStudySeconds" INTEGER,
    "anchorCourseId" TEXT,
    "isRequired" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL,
    "estimatedMinutes" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "learning_path_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_path_enrollments" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "pathId" TEXT NOT NULL,
    "via" "PathEnrollmentVia" NOT NULL DEFAULT 'SELF',
    "status" "PathEnrollmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "learning_path_enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "skills" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "masteryCriteria" JSONB NOT NULL,
    "status" "SkillStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "skills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_skills" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "mastery" "MasteryLevel" NOT NULL DEFAULT 'NOT_STARTED',
    "evidenceSummary" TEXT,
    "instructorVerified" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_skills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "skill_assessments" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "evidenceType" "SkillEvidenceType" NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT,
    "result" TEXT,
    "notes" TEXT,
    "examinerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "skill_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "XPRule" (
    "id" TEXT NOT NULL,
    "eventType" "XpEventType" NOT NULL,
    "points" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "XPRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "xp_transactions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "eventType" "XpEventType" NOT NULL,
    "points" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "sourceType" TEXT,
    "sourceId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "adminAdjustmentById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "xp_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "achievements" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "icon" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "rarityLabel" TEXT,
    "xpReward" INTEGER NOT NULL DEFAULT 0,
    "criteria" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "achievements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_achievements" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "achievementId" TEXT NOT NULL,
    "earnedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "progressSnapshot" JSONB,

    CONSTRAINT "student_achievements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_streaks" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "currentStreak" INTEGER NOT NULL DEFAULT 0,
    "longestStreak" INTEGER NOT NULL DEFAULT 0,
    "lastQualifyingDay" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_streaks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_recommendations" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "LearningRecommendationKind" NOT NULL,
    "reason" TEXT NOT NULL,
    "refType" TEXT NOT NULL,
    "refId" TEXT NOT NULL,
    "refTitle" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 50,
    "status" "LearningRecommendationStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "learning_recommendations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "learning_path_stages_pathId_order_key" ON "learning_path_stages"("pathId", "order");

-- CreateIndex
CREATE INDEX "learning_path_items_kind_idx" ON "learning_path_items"("kind");

-- CreateIndex
CREATE UNIQUE INDEX "learning_path_items_stageId_order_key" ON "learning_path_items"("stageId", "order");

-- CreateIndex
CREATE INDEX "learning_path_enrollments_pathId_idx" ON "learning_path_enrollments"("pathId");

-- CreateIndex
CREATE UNIQUE INDEX "learning_path_enrollments_userId_pathId_key" ON "learning_path_enrollments"("userId", "pathId");

-- CreateIndex
CREATE UNIQUE INDEX "skills_slug_key" ON "skills"("slug");

-- CreateIndex
CREATE INDEX "skills_category_displayOrder_idx" ON "skills"("category", "displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "student_skills_userId_skillId_key" ON "student_skills"("userId", "skillId");

-- CreateIndex
CREATE INDEX "skill_assessments_userId_skillId_idx" ON "skill_assessments"("userId", "skillId");

-- CreateIndex
CREATE UNIQUE INDEX "skill_assessments_userId_skillId_evidenceType_sourceType_so_key" ON "skill_assessments"("userId", "skillId", "evidenceType", "sourceType", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "XPRule_eventType_key" ON "XPRule"("eventType");

-- CreateIndex
CREATE UNIQUE INDEX "xp_transactions_idempotencyKey_key" ON "xp_transactions"("idempotencyKey");

-- CreateIndex
CREATE INDEX "xp_transactions_userId_createdAt_idx" ON "xp_transactions"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "xp_transactions_userId_eventType_idx" ON "xp_transactions"("userId", "eventType");

-- CreateIndex
CREATE UNIQUE INDEX "achievements_slug_key" ON "achievements"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "student_achievements_userId_achievementId_key" ON "student_achievements"("userId", "achievementId");

-- CreateIndex
CREATE UNIQUE INDEX "student_streaks_userId_key" ON "student_streaks"("userId");

-- CreateIndex
CREATE INDEX "learning_recommendations_userId_status_priority_idx" ON "learning_recommendations"("userId", "status", "priority");

-- CreateIndex
CREATE UNIQUE INDEX "learning_recommendations_userId_kind_refType_refId_key" ON "learning_recommendations"("userId", "kind", "refType", "refId");

-- AddForeignKey
ALTER TABLE "learning_path_stages" ADD CONSTRAINT "learning_path_stages_pathId_fkey" FOREIGN KEY ("pathId") REFERENCES "learning_paths"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_path_items" ADD CONSTRAINT "learning_path_items_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "learning_path_stages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_path_items" ADD CONSTRAINT "learning_path_items_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_path_items" ADD CONSTRAINT "learning_path_items_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_path_items" ADD CONSTRAINT "learning_path_items_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "quizzes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_path_enrollments" ADD CONSTRAINT "learning_path_enrollments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_path_enrollments" ADD CONSTRAINT "learning_path_enrollments_pathId_fkey" FOREIGN KEY ("pathId") REFERENCES "learning_paths"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_skills" ADD CONSTRAINT "student_skills_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_skills" ADD CONSTRAINT "student_skills_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "skills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skill_assessments" ADD CONSTRAINT "skill_assessments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skill_assessments" ADD CONSTRAINT "skill_assessments_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "skills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skill_assessments" ADD CONSTRAINT "skill_assessments_examinerId_fkey" FOREIGN KEY ("examinerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "xp_transactions" ADD CONSTRAINT "xp_transactions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_achievements" ADD CONSTRAINT "student_achievements_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_achievements" ADD CONSTRAINT "student_achievements_achievementId_fkey" FOREIGN KEY ("achievementId") REFERENCES "achievements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_streaks" ADD CONSTRAINT "student_streaks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_recommendations" ADD CONSTRAINT "learning_recommendations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Data migration: existing LearningPathCourse rows become items of a default
-- stage per path (order preserved; isRequired carried over).
INSERT INTO "learning_path_stages" ("id", "pathId", "title", "description", "order", "createdAt", "updatedAt")
SELECT
  'stg_' || "id",
  "id",
  'Core courses',
  'Courses originally attached to this learning path (migrated from the Phase 04 course list).',
  0,
  NOW(),
  NOW()
FROM "learning_paths" p
WHERE NOT EXISTS (SELECT 1 FROM "learning_path_stages" s WHERE s."pathId" = p."id");

INSERT INTO "learning_path_items" ("id", "stageId", "kind", "courseId", "isRequired", "order", "createdAt", "updatedAt")
SELECT
  'itm_' || lpc."pathId" || '_' || lpc."courseId",
  'stg_' || lpc."pathId",
  'COURSE',
  lpc."courseId",
  lpc."isRequired",
  lpc."order",
  NOW(),
  NOW()
FROM "learning_path_courses" lpc
WHERE NOT EXISTS (SELECT 1 FROM "learning_path_items" i WHERE i."stageId" = 'stg_' || lpc."pathId" AND i."courseId" = lpc."courseId");
