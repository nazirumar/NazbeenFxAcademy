-- CreateEnum
CREATE TYPE "AIMessageRole" AS ENUM ('USER', 'ASSISTANT');

-- CreateEnum
CREATE TYPE "EvidenceStrength" AS ENUM ('VERY_LIMITED', 'PRELIMINARY', 'SUBSTANTIAL');

-- CreateEnum
CREATE TYPE "InsightStatus" AS ENUM ('NEW', 'DISMISSED');

-- CreateEnum
CREATE TYPE "AIReviewPeriodType" AS ENUM ('WEEKLY', 'MONTHLY', 'CUSTOM');

-- CreateEnum
CREATE TYPE "FeedbackRating" AS ENUM ('UP', 'DOWN');

-- CreateTable
CREATE TABLE "ai_journal_conversations" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'New conversation',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_journal_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_journal_messages" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "AIMessageRole" NOT NULL,
    "content" TEXT NOT NULL,
    "provider" TEXT,
    "model" TEXT,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "latencyMs" INTEGER,
    "contextPeriod" TEXT,
    "contextNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_journal_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_journal_insights" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "evidence" JSONB NOT NULL,
    "narrative" TEXT,
    "provider" TEXT,
    "model" TEXT,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "evidenceStrength" "EvidenceStrength" NOT NULL,
    "status" "InsightStatus" NOT NULL DEFAULT 'NEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_journal_insights_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_journal_reviews" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "periodType" "AIReviewPeriodType" NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "journalData" JSONB NOT NULL,
    "aiSections" JSONB,
    "provider" TEXT,
    "model" TEXT,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_journal_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_journal_goals" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "evidence" JSONB,
    "startDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "targetDate" TIMESTAMP(3),
    "objective" TEXT NOT NULL,
    "completionCriteria" TEXT NOT NULL,
    "status" "GoalStatus" NOT NULL DEFAULT 'ACTIVE',
    "progressNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_journal_goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_journal_feedback" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rating" "FeedbackRating" NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_journal_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_usage_records" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_usage_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_journal_conversations_userId_updatedAt_idx" ON "ai_journal_conversations"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "ai_journal_messages_userId_createdAt_idx" ON "ai_journal_messages"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ai_journal_messages_conversationId_createdAt_idx" ON "ai_journal_messages"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "ai_journal_insights_userId_createdAt_idx" ON "ai_journal_insights"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ai_journal_insights_userId_status_idx" ON "ai_journal_insights"("userId", "status");

-- CreateIndex
CREATE INDEX "ai_journal_reviews_userId_periodStart_idx" ON "ai_journal_reviews"("userId", "periodStart");

-- CreateIndex
CREATE INDEX "ai_journal_goals_userId_status_idx" ON "ai_journal_goals"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ai_journal_feedback_userId_messageId_key" ON "ai_journal_feedback"("userId", "messageId");

-- CreateIndex
CREATE INDEX "ai_usage_records_userId_createdAt_idx" ON "ai_usage_records"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "ai_journal_conversations" ADD CONSTRAINT "ai_journal_conversations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_journal_messages" ADD CONSTRAINT "ai_journal_messages_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "ai_journal_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_journal_insights" ADD CONSTRAINT "ai_journal_insights_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_journal_reviews" ADD CONSTRAINT "ai_journal_reviews_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_journal_goals" ADD CONSTRAINT "ai_journal_goals_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_journal_feedback" ADD CONSTRAINT "ai_journal_feedback_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "ai_journal_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_usage_records" ADD CONSTRAINT "ai_usage_records_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
