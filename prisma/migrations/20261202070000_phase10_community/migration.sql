-- CreateEnum
CREATE TYPE "CommunitySpaceKind" AS ENUM ('GENERAL', 'COURSE');

-- CreateEnum
CREATE TYPE "CommunityPosting" AS ENUM ('OPEN', 'STAFF_ONLY');

-- CreateEnum
CREATE TYPE "CommunitySpaceStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "DiscussionType" AS ENUM ('GENERAL', 'QUESTION', 'EDUCATIONAL_ANALYSIS', 'STRATEGY_DISCUSSION', 'ANNOUNCEMENT', 'COURSE_QUESTION');

-- CreateEnum
CREATE TYPE "CommunityContentStatus" AS ENUM ('VISIBLE', 'REMOVED');

-- CreateEnum
CREATE TYPE "ReactionTarget" AS ENUM ('THREAD', 'POST');

-- CreateEnum
CREATE TYPE "ReactionKind" AS ENUM ('HELPFUL', 'INSIGHTFUL', 'SUPPORT');

-- CreateEnum
CREATE TYPE "ReportTargetType" AS ENUM ('THREAD', 'POST', 'USER');

-- CreateEnum
CREATE TYPE "ReportReason" AS ENUM ('SPAM', 'SCAM', 'HARASSMENT', 'ABUSIVE_CONTENT', 'MISLEADING_FINANCIAL_CLAIMS', 'PRIVACY_VIOLATION', 'INAPPROPRIATE_CONTENT', 'OTHER');

-- CreateEnum
CREATE TYPE "CommunityReportStatus" AS ENUM ('OPEN', 'ACTIONED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "ModerationActionKind" AS ENUM ('REMOVE_THREAD', 'RESTORE_THREAD', 'REMOVE_POST', 'RESTORE_POST', 'PIN_THREAD', 'UNPIN_THREAD', 'LOCK_THREAD', 'UNLOCK_THREAD', 'WARN_USER', 'SUSPEND_COMMUNITY_ACCESS', 'LIFT_COMMUNITY_SUSPENSION', 'BAN_USER', 'UNBAN_USER', 'DISMISS_REPORT');

-- CreateEnum
CREATE TYPE "CommunityStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'BANNED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'COMMUNITY_REPLY';
ALTER TYPE "NotificationType" ADD VALUE 'COMMUNITY_MENTION';
ALTER TYPE "NotificationType" ADD VALUE 'COMMUNITY_ANSWER_ACCEPTED';
ALTER TYPE "NotificationType" ADD VALUE 'COMMUNITY_THREAD_ACTIVITY';
ALTER TYPE "NotificationType" ADD VALUE 'COMMUNITY_SPACE_ACTIVITY';
ALTER TYPE "NotificationType" ADD VALUE 'COMMUNITY_MODERATION';

-- DropIndex
DROP INDEX IF EXISTS "knowledge_chunks_trgm_idx";

-- AlterTable
ALTER TABLE "profiles" ADD COLUMN     "activityVisible" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "communityStatus" "CommunityStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "communitySuspendedUntil" TIMESTAMP(3),
ADD COLUMN     "communityVisible" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "experienceLevel" TEXT,
ADD COLUMN     "interests" TEXT,
ADD COLUMN     "username" TEXT;

-- AlterTable
ALTER TABLE "user_preferences" ADD COLUMN     "notifyCommunity" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "community_spaces" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "kind" "CommunitySpaceKind" NOT NULL DEFAULT 'GENERAL',
    "courseId" TEXT,
    "posting" "CommunityPosting" NOT NULL DEFAULT 'OPEN',
    "status" "CommunitySpaceStatus" NOT NULL DEFAULT 'ACTIVE',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "community_spaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discussion_threads" (
    "id" TEXT NOT NULL,
    "spaceId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" "DiscussionType" NOT NULL DEFAULT 'GENERAL',
    "bodyMd" TEXT NOT NULL,
    "bodyHtml" TEXT NOT NULL,
    "bodyPlain" TEXT NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "CommunityContentStatus" NOT NULL DEFAULT 'VISIBLE',
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "acceptedPostId" TEXT,
    "replyCount" INTEGER NOT NULL DEFAULT 0,
    "reactionCount" INTEGER NOT NULL DEFAULT 0,
    "lastPostAt" TIMESTAMP(3),
    "courseId" TEXT,
    "lessonId" TEXT,
    "removedById" TEXT,
    "removedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "discussion_threads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discussion_posts" (
    "id" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "parentPostId" TEXT,
    "depth" INTEGER NOT NULL DEFAULT 0,
    "bodyMd" TEXT NOT NULL,
    "bodyHtml" TEXT NOT NULL,
    "bodyPlain" TEXT NOT NULL,
    "status" "CommunityContentStatus" NOT NULL DEFAULT 'VISIBLE',
    "acceptedAt" TIMESTAMP(3),
    "editedAt" TIMESTAMP(3),
    "removedById" TEXT,
    "removedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "discussion_posts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discussion_reactions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "targetType" "ReactionTarget" NOT NULL,
    "targetId" TEXT NOT NULL,
    "threadId" TEXT,
    "postId" TEXT,
    "reaction" "ReactionKind" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "discussion_reactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discussion_bookmarks" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "discussion_bookmarks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "space_follows" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "spaceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "space_follows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discussion_follows" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "discussion_follows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discussion_mentions" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "mentionedUserId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "discussion_mentions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "community_reports" (
    "id" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "targetType" "ReportTargetType" NOT NULL,
    "targetId" TEXT NOT NULL,
    "threadId" TEXT,
    "postId" TEXT,
    "reportedUserId" TEXT,
    "reason" "ReportReason" NOT NULL,
    "details" TEXT,
    "status" "CommunityReportStatus" NOT NULL DEFAULT 'OPEN',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "resolutionNote" TEXT,
    "actionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "community_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "moderation_actions" (
    "id" TEXT NOT NULL,
    "moderatorId" TEXT NOT NULL,
    "action" "ModerationActionKind" NOT NULL,
    "targetType" "ReportTargetType" NOT NULL,
    "threadId" TEXT,
    "postId" TEXT,
    "targetUserId" TEXT,
    "reportId" TEXT,
    "reason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "moderation_actions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "community_blocks" (
    "id" TEXT NOT NULL,
    "blockerId" TEXT NOT NULL,
    "blockedId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "community_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "community_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "postingEnabled" BOOLEAN NOT NULL DEFAULT true,
    "guidelinesMd" TEXT,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "community_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "community_spaces_slug_key" ON "community_spaces"("slug");

-- CreateIndex
CREATE INDEX "community_spaces_status_sortOrder_idx" ON "community_spaces"("status", "sortOrder");

-- CreateIndex
CREATE INDEX "community_spaces_courseId_idx" ON "community_spaces"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "discussion_threads_acceptedPostId_key" ON "discussion_threads"("acceptedPostId");

-- CreateIndex
CREATE INDEX "discussion_threads_spaceId_status_pinned_lastPostAt_idx" ON "discussion_threads"("spaceId", "status", "pinned", "lastPostAt" DESC);

-- CreateIndex
CREATE INDEX "discussion_threads_authorId_createdAt_idx" ON "discussion_threads"("authorId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "discussion_threads_courseId_status_idx" ON "discussion_threads"("courseId", "status");

-- CreateIndex
CREATE INDEX "discussion_threads_status_createdAt_idx" ON "discussion_threads"("status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "discussion_posts_threadId_status_createdAt_idx" ON "discussion_posts"("threadId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "discussion_posts_parentPostId_idx" ON "discussion_posts"("parentPostId");

-- CreateIndex
CREATE INDEX "discussion_posts_authorId_createdAt_idx" ON "discussion_posts"("authorId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "discussion_reactions_threadId_idx" ON "discussion_reactions"("threadId");

-- CreateIndex
CREATE INDEX "discussion_reactions_postId_idx" ON "discussion_reactions"("postId");

-- CreateIndex
CREATE INDEX "discussion_reactions_targetId_idx" ON "discussion_reactions"("targetId");

-- CreateIndex
CREATE UNIQUE INDEX "discussion_reactions_userId_targetType_targetId_key" ON "discussion_reactions"("userId", "targetType", "targetId");

-- CreateIndex
CREATE INDEX "discussion_bookmarks_userId_createdAt_idx" ON "discussion_bookmarks"("userId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "discussion_bookmarks_userId_threadId_key" ON "discussion_bookmarks"("userId", "threadId");

-- CreateIndex
CREATE INDEX "space_follows_spaceId_idx" ON "space_follows"("spaceId");

-- CreateIndex
CREATE UNIQUE INDEX "space_follows_userId_spaceId_key" ON "space_follows"("userId", "spaceId");

-- CreateIndex
CREATE INDEX "discussion_follows_threadId_idx" ON "discussion_follows"("threadId");

-- CreateIndex
CREATE UNIQUE INDEX "discussion_follows_userId_threadId_key" ON "discussion_follows"("userId", "threadId");

-- CreateIndex
CREATE INDEX "discussion_mentions_mentionedUserId_createdAt_idx" ON "discussion_mentions"("mentionedUserId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "discussion_mentions_postId_mentionedUserId_key" ON "discussion_mentions"("postId", "mentionedUserId");

-- CreateIndex
CREATE INDEX "community_reports_reporterId_targetType_targetId_idx" ON "community_reports"("reporterId", "targetType", "targetId");

-- CreateIndex
CREATE INDEX "community_reports_status_createdAt_idx" ON "community_reports"("status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "community_reports_reporterId_idx" ON "community_reports"("reporterId");

-- CreateIndex
CREATE INDEX "moderation_actions_moderatorId_createdAt_idx" ON "moderation_actions"("moderatorId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "moderation_actions_targetUserId_createdAt_idx" ON "moderation_actions"("targetUserId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "moderation_actions_action_createdAt_idx" ON "moderation_actions"("action", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "community_blocks_blockedId_idx" ON "community_blocks"("blockedId");

-- CreateIndex
CREATE UNIQUE INDEX "community_blocks_blockerId_blockedId_key" ON "community_blocks"("blockerId", "blockedId");

-- CreateIndex
CREATE UNIQUE INDEX "profiles_username_key" ON "profiles"("username");

-- AddForeignKey
ALTER TABLE "community_spaces" ADD CONSTRAINT "community_spaces_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "community_spaces" ADD CONSTRAINT "community_spaces_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_threads" ADD CONSTRAINT "discussion_threads_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "community_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_threads" ADD CONSTRAINT "discussion_threads_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_threads" ADD CONSTRAINT "discussion_threads_acceptedPostId_fkey" FOREIGN KEY ("acceptedPostId") REFERENCES "discussion_posts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_threads" ADD CONSTRAINT "discussion_threads_removedById_fkey" FOREIGN KEY ("removedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_threads" ADD CONSTRAINT "discussion_threads_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_threads" ADD CONSTRAINT "discussion_threads_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_posts" ADD CONSTRAINT "discussion_posts_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "discussion_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_posts" ADD CONSTRAINT "discussion_posts_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_posts" ADD CONSTRAINT "discussion_posts_parentPostId_fkey" FOREIGN KEY ("parentPostId") REFERENCES "discussion_posts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_posts" ADD CONSTRAINT "discussion_posts_removedById_fkey" FOREIGN KEY ("removedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_reactions" ADD CONSTRAINT "discussion_reactions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_reactions" ADD CONSTRAINT "discussion_reactions_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "discussion_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_reactions" ADD CONSTRAINT "discussion_reactions_postId_fkey" FOREIGN KEY ("postId") REFERENCES "discussion_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_bookmarks" ADD CONSTRAINT "discussion_bookmarks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_bookmarks" ADD CONSTRAINT "discussion_bookmarks_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "discussion_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "space_follows" ADD CONSTRAINT "space_follows_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "space_follows" ADD CONSTRAINT "space_follows_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "community_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_follows" ADD CONSTRAINT "discussion_follows_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_follows" ADD CONSTRAINT "discussion_follows_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "discussion_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_mentions" ADD CONSTRAINT "discussion_mentions_postId_fkey" FOREIGN KEY ("postId") REFERENCES "discussion_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_mentions" ADD CONSTRAINT "discussion_mentions_mentionedUserId_fkey" FOREIGN KEY ("mentionedUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discussion_mentions" ADD CONSTRAINT "discussion_mentions_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "community_reports" ADD CONSTRAINT "community_reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "community_reports" ADD CONSTRAINT "community_reports_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_moderatorId_fkey" FOREIGN KEY ("moderatorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "community_blocks" ADD CONSTRAINT "community_blocks_blockerId_fkey" FOREIGN KEY ("blockerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "community_blocks" ADD CONSTRAINT "community_blocks_blockedId_fkey" FOREIGN KEY ("blockedId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "community_settings" ADD CONSTRAINT "community_settings_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Phase 10 search: full-text index over title + plain-text body (plain
-- PostgreSQL text search — no extension required, unlike the Phase 09
-- pg_trgm secondary indexes applied via scripts/apply-phase09-indexes.ts).
CREATE INDEX IF NOT EXISTS "community_threads_fts_idx"
  ON "discussion_threads" USING gin (to_tsvector('english', title || ' ' || "bodyPlain"));
