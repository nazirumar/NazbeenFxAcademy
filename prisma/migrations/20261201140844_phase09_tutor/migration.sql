-- CreateEnum
CREATE TYPE "TutorMode" AS ENUM ('SIMPLE', 'DETAILED', 'STEP_BY_STEP', 'EXAMPLE', 'COMPARE', 'REVISION', 'ASK_ME', 'QUIZ_ME');

-- CreateEnum
CREATE TYPE "TutorLanguage" AS ENUM ('EN', 'HA');

-- CreateEnum
CREATE TYPE "TutorAnswerStyle" AS ENUM ('CONCISE', 'DETAILED');

-- CreateEnum
CREATE TYPE "TutorMessageKind" AS ENUM ('CHAT', 'SUMMARY');

-- CreateEnum
CREATE TYPE "KnowledgeSourceType" AS ENUM ('LESSON', 'ARTICLE', 'PDF', 'NOTE', 'EXTERNAL', 'INSTRUCTOR');

-- CreateEnum
CREATE TYPE "KnowledgeAccessLevel" AS ENUM ('PUBLIC', 'ENROLLED', 'PREMIUM');

-- CreateEnum
CREATE TYPE "KnowledgeProcessingStatus" AS ENUM ('PENDING', 'PROCESSING', 'READY', 'FAILED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "KnowledgeApproval" AS ENUM ('PENDING_APPROVAL', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "TutorTopicCategory" AS ENUM ('FOREX_FOUNDATIONS', 'TECHNICAL_ANALYSIS', 'SMART_MONEY_CONCEPTS', 'ICT_CONCEPTS', 'CRT', 'RISK_MANAGEMENT', 'TRADING_PSYCHOLOGY');

-- CreateEnum
CREATE TYPE "FlashcardSourceType" AS ENUM ('LESSON', 'TOPIC', 'MANUAL');

-- CreateEnum
CREATE TYPE "FlashcardStatus" AS ENUM ('REVIEWING', 'UNDERSTOOD');

-- CreateEnum
CREATE TYPE "PracticeQuestionType" AS ENUM ('SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER', 'CONCEPT');

-- CreateEnum
CREATE TYPE "PracticeQuizStatus" AS ENUM ('READY', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "RecommendationKind" AS ENUM ('REVIEW_TOPIC', 'PREREQUISITE_LESSON', 'PRACTICE_CONCEPT', 'RETRY_QUIZ', 'NEXT_MODULE');

-- CreateEnum
CREATE TYPE "RecommendationStatus" AS ENUM ('OPEN', 'ACCEPTED', 'DISMISSED', 'DONE');

-- CreateTable
CREATE TABLE "tutor_conversations" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'New conversation',
    "mode" "TutorMode" NOT NULL DEFAULT 'DETAILED',
    "level" "Difficulty" NOT NULL DEFAULT 'BEGINNER',
    "language" "TutorLanguage" NOT NULL DEFAULT 'EN',
    "courseId" TEXT,
    "lessonId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tutor_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tutor_messages" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "AIMessageRole" NOT NULL,
    "kind" "TutorMessageKind" NOT NULL DEFAULT 'CHAT',
    "content" TEXT NOT NULL,
    "provider" TEXT,
    "model" TEXT,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "latencyMs" INTEGER,
    "citations" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tutor_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tutor_feedback" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rating" "FeedbackRating" NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tutor_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tutor_preferences" (
    "userId" TEXT NOT NULL,
    "level" "Difficulty" NOT NULL DEFAULT 'BEGINNER',
    "answerStyle" "TutorAnswerStyle" NOT NULL DEFAULT 'CONCISE',
    "language" "TutorLanguage" NOT NULL DEFAULT 'EN',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tutor_preferences_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "knowledge_sources" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "sourceType" "KnowledgeSourceType" NOT NULL,
    "accessLevel" "KnowledgeAccessLevel" NOT NULL DEFAULT 'PUBLIC',
    "status" "KnowledgeProcessingStatus" NOT NULL DEFAULT 'PENDING',
    "approval" "KnowledgeApproval" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "courseId" TEXT,
    "lessonId" TEXT,
    "moduleId" TEXT,
    "contentVersion" INTEGER NOT NULL DEFAULT 1,
    "fileName" TEXT,
    "mimeType" TEXT,
    "sizeBytes" INTEGER,
    "externalUrl" TEXT,
    "textHash" TEXT,
    "extractedText" TEXT,
    "chunkCount" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "approvedById" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "knowledge_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "knowledge_chunks" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "sectionTitle" TEXT,
    "content" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "knowledge_chunks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "knowledge_processing_jobs" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "status" "KnowledgeProcessingStatus" NOT NULL,
    "detail" TEXT,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "knowledge_processing_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tutor_topics" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" "TutorTopicCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "difficulty" "Difficulty" NOT NULL,
    "objectives" JSONB NOT NULL,
    "relatedTopicSlugs" JSONB NOT NULL DEFAULT '[]',
    "lessonLinks" JSONB NOT NULL DEFAULT '[]',
    "contentMd" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tutor_topics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tutor_flashcards" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "example" TEXT,
    "topicSlug" TEXT,
    "difficulty" "Difficulty" NOT NULL DEFAULT 'BEGINNER',
    "sourceType" "FlashcardSourceType" NOT NULL,
    "sourceRef" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tutor_flashcards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "flashcard_progress" (
    "id" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "box" INTEGER NOT NULL DEFAULT 1,
    "dueAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastReviewedAt" TIMESTAMP(3),
    "reviewCount" INTEGER NOT NULL DEFAULT 0,
    "correctCount" INTEGER NOT NULL DEFAULT 0,
    "status" "FlashcardStatus" NOT NULL DEFAULT 'REVIEWING',

    CONSTRAINT "flashcard_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tutor_practice_quizzes" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "topicSlug" TEXT,
    "courseId" TEXT,
    "lessonId" TEXT,
    "difficulty" "Difficulty" NOT NULL,
    "status" "PracticeQuizStatus" NOT NULL DEFAULT 'READY',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tutor_practice_quizzes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tutor_practice_questions" (
    "id" TEXT NOT NULL,
    "quizId" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "type" "PracticeQuestionType" NOT NULL,
    "prompt" TEXT NOT NULL,
    "options" JSONB,
    "correctAnswer" JSONB NOT NULL,
    "explanation" TEXT,
    "sourceRef" JSONB,
    "points" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "tutor_practice_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tutor_practice_attempts" (
    "id" TEXT NOT NULL,
    "quizId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "answers" JSONB NOT NULL,
    "scorePercent" INTEGER NOT NULL,
    "perQuestion" JSONB NOT NULL,
    "aiGraded" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tutor_practice_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tutor_recommendations" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "RecommendationKind" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "evidence" JSONB NOT NULL,
    "targetRef" JSONB,
    "status" "RecommendationStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tutor_recommendations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tutor_conversations_userId_updatedAt_idx" ON "tutor_conversations"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "tutor_messages_userId_createdAt_idx" ON "tutor_messages"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "tutor_messages_conversationId_createdAt_idx" ON "tutor_messages"("conversationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "tutor_feedback_userId_messageId_key" ON "tutor_feedback"("userId", "messageId");

-- CreateIndex
CREATE INDEX "knowledge_sources_status_approval_idx" ON "knowledge_sources"("status", "approval");

-- CreateIndex
CREATE INDEX "knowledge_sources_courseId_idx" ON "knowledge_sources"("courseId");

-- CreateIndex
CREATE INDEX "knowledge_chunks_sourceId_idx" ON "knowledge_chunks"("sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "knowledge_chunks_sourceId_ordinal_key" ON "knowledge_chunks"("sourceId", "ordinal");

-- CreateIndex
CREATE INDEX "knowledge_processing_jobs_sourceId_startedAt_idx" ON "knowledge_processing_jobs"("sourceId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "tutor_topics_slug_key" ON "tutor_topics"("slug");

-- CreateIndex
CREATE INDEX "tutor_topics_category_difficulty_idx" ON "tutor_topics"("category", "difficulty");

-- CreateIndex
CREATE INDEX "tutor_flashcards_userId_updatedAt_idx" ON "tutor_flashcards"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "tutor_flashcards_userId_topicSlug_idx" ON "tutor_flashcards"("userId", "topicSlug");

-- CreateIndex
CREATE INDEX "flashcard_progress_userId_dueAt_idx" ON "flashcard_progress"("userId", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "flashcard_progress_cardId_userId_key" ON "flashcard_progress"("cardId", "userId");

-- CreateIndex
CREATE INDEX "tutor_practice_quizzes_userId_createdAt_idx" ON "tutor_practice_quizzes"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "tutor_practice_questions_quizId_ordinal_idx" ON "tutor_practice_questions"("quizId", "ordinal");

-- CreateIndex
CREATE INDEX "tutor_practice_attempts_userId_createdAt_idx" ON "tutor_practice_attempts"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "tutor_recommendations_userId_status_idx" ON "tutor_recommendations"("userId", "status");

-- AddForeignKey
ALTER TABLE "tutor_conversations" ADD CONSTRAINT "tutor_conversations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_conversations" ADD CONSTRAINT "tutor_conversations_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_conversations" ADD CONSTRAINT "tutor_conversations_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_messages" ADD CONSTRAINT "tutor_messages_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "tutor_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_feedback" ADD CONSTRAINT "tutor_feedback_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "tutor_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_preferences" ADD CONSTRAINT "tutor_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "knowledge_sources" ADD CONSTRAINT "knowledge_sources_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "knowledge_sources" ADD CONSTRAINT "knowledge_sources_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "knowledge_sources" ADD CONSTRAINT "knowledge_sources_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "knowledge_sources" ADD CONSTRAINT "knowledge_sources_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "knowledge_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "knowledge_processing_jobs" ADD CONSTRAINT "knowledge_processing_jobs_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "knowledge_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_flashcards" ADD CONSTRAINT "tutor_flashcards_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flashcard_progress" ADD CONSTRAINT "flashcard_progress_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "tutor_flashcards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flashcard_progress" ADD CONSTRAINT "flashcard_progress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_practice_quizzes" ADD CONSTRAINT "tutor_practice_quizzes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_practice_questions" ADD CONSTRAINT "tutor_practice_questions_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "tutor_practice_quizzes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_practice_attempts" ADD CONSTRAINT "tutor_practice_attempts_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "tutor_practice_quizzes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_practice_attempts" ADD CONSTRAINT "tutor_practice_attempts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_recommendations" ADD CONSTRAINT "tutor_recommendations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
