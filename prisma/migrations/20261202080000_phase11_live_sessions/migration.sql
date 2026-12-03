-- CreateEnum
CREATE TYPE "LiveSessionType" AS ENUM ('LIVE_CLASS', 'WEBINAR', 'WORKSHOP', 'QA_SESSION', 'MENTORSHIP', 'STRATEGY_REVIEW', 'COURSE_LIVE', 'COMMUNITY_SESSION');

-- CreateEnum
CREATE TYPE "LiveSessionStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'SCHEDULED', 'LIVE', 'COMPLETED', 'CANCELLED', 'POSTPONED');

-- CreateEnum
CREATE TYPE "LiveSessionVisibility" AS ENUM ('PUBLIC', 'MEMBERS', 'PAID_MEMBERS', 'COURSE_ENROLLED', 'PRIVATE');

-- CreateEnum
CREATE TYPE "LiveRegistrationStatus" AS ENUM ('REGISTERED', 'WAITLISTED', 'CANCELLED', 'ATTENDED', 'ABSENT');

-- CreateEnum
CREATE TYPE "LiveAttendanceStatus" AS ENUM ('ATTENDED', 'PARTIAL', 'ABSENT');

-- CreateEnum
CREATE TYPE "LiveAttendanceMethod" AS ENUM ('MANUAL_INSTRUCTOR', 'MANUAL_ADMIN', 'CHECKIN_CODE', 'PROVIDER_IMPORT');

-- CreateEnum
CREATE TYPE "LiveResourceKind" AS ENUM ('PDF', 'SLIDES', 'WORKSHEET', 'IMAGE', 'EXTERNAL_LINK', 'OUTLINE', 'ASSIGNMENT');

-- CreateEnum
CREATE TYPE "LiveReplayStatus" AS ENUM ('NOT_AVAILABLE', 'PROCESSING', 'AVAILABLE', 'RESTRICTED', 'REMOVED');

-- CreateEnum
CREATE TYPE "LiveReplayAccess" AS ENUM ('SESSION_ACCESS', 'COURSE_ONLY', 'MEMBERS', 'PUBLIC');

-- CreateEnum
CREATE TYPE "LiveReminderKind" AS ENUM ('REMINDER_24H', 'REMINDER_1H', 'REMINDER_15M', 'SESSION_STARTING', 'SESSION_RESCHEDULED', 'SESSION_POSTPONED', 'SESSION_CANCELLED', 'SESSION_REPLAY', 'SESSION_RESOURCE', 'WAITLIST_PROMOTED');

-- CreateEnum
CREATE TYPE "LiveReminderDeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "LiveProviderKind" AS ENUM ('EXTERNAL_LINK', 'API', 'EMBEDDED');

-- CreateEnum
CREATE TYPE "LiveSessionInstructorRole" AS ENUM ('LEAD', 'SUPPORT');

-- CreateTable
CREATE TABLE "live_sessions" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "descriptionMd" TEXT NOT NULL,
    "descriptionHtml" TEXT NOT NULL,
    "descriptionPlain" TEXT NOT NULL,
    "type" "LiveSessionType" NOT NULL,
    "categoryId" TEXT,
    "status" "LiveSessionStatus" NOT NULL DEFAULT 'DRAFT',
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "capacity" INTEGER,
    "registrationCount" INTEGER NOT NULL DEFAULT 0,
    "waitlistEnabled" BOOLEAN NOT NULL DEFAULT false,
    "registrationDeadline" TIMESTAMP(3),
    "visibility" "LiveSessionVisibility" NOT NULL DEFAULT 'MEMBERS',
    "joinWindowMinutes" INTEGER NOT NULL DEFAULT 15,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "providerId" TEXT,
    "meetingUrl" TEXT,
    "meetingInstructions" TEXT,
    "courseId" TEXT,
    "lessonId" TEXT,
    "communityThreadId" TEXT,
    "communitySpaceId" TEXT,
    "checkinCodeHash" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "live_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "live_session_instructors" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "LiveSessionInstructorRole" NOT NULL DEFAULT 'LEAD',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "live_session_instructors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "live_session_registrations" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "LiveRegistrationStatus" NOT NULL DEFAULT 'REGISTERED',
    "waitlistPosition" INTEGER,
    "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMP(3),
    "notes" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "live_session_registrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "live_session_attendance" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "LiveAttendanceStatus" NOT NULL DEFAULT 'ABSENT',
    "method" "LiveAttendanceMethod" NOT NULL,
    "joinAt" TIMESTAMP(3),
    "leaveAt" TIMESTAMP(3),
    "durationMinutes" INTEGER,
    "recordedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "live_session_attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "live_session_resources" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" "LiveResourceKind" NOT NULL,
    "storageKey" TEXT,
    "externalUrl" TEXT,
    "mimeType" TEXT,
    "sizeBytes" INTEGER,
    "visibleFrom" TIMESTAMP(3),
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "live_session_resources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "live_session_recordings" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "provider" TEXT,
    "url" TEXT,
    "storageKey" TEXT,
    "status" "LiveReplayStatus" NOT NULL DEFAULT 'NOT_AVAILABLE',
    "accessLevel" "LiveReplayAccess" NOT NULL DEFAULT 'SESSION_ACCESS',
    "publishedAt" TIMESTAMP(3),
    "publishedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "live_session_recordings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "live_session_reminders" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "registrationId" TEXT,
    "userId" TEXT NOT NULL,
    "kind" "LiveReminderKind" NOT NULL,
    "scheduledFor" TIMESTAMP(3) NOT NULL,
    "status" "LiveReminderDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "sentAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "live_session_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "live_session_providers" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "LiveProviderKind" NOT NULL DEFAULT 'EXTERNAL_LINK',
    "allowedDomains" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "config" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "live_session_providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "live_session_feedback" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "overall" INTEGER NOT NULL,
    "clarity" INTEGER,
    "instructorRating" INTEGER,
    "suggestion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "live_session_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "live_session_audit_logs" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT,
    "actorId" TEXT NOT NULL,
    "actorEmail" TEXT,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "live_session_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "live_session_categories" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "live_session_categories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "live_sessions_slug_key" ON "live_sessions"("slug");

-- CreateIndex
CREATE INDEX "live_sessions_status_startsAt_idx" ON "live_sessions"("status", "startsAt");

-- CreateIndex
CREATE INDEX "live_sessions_status_featured_startsAt_idx" ON "live_sessions"("status", "featured", "startsAt");

-- CreateIndex
CREATE INDEX "live_sessions_startsAt_idx" ON "live_sessions"("startsAt");

-- CreateIndex
CREATE INDEX "live_sessions_courseId_status_idx" ON "live_sessions"("courseId", "status");

-- CreateIndex
CREATE INDEX "live_session_instructors_userId_idx" ON "live_session_instructors"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "live_session_instructors_sessionId_userId_key" ON "live_session_instructors"("sessionId", "userId");

-- CreateIndex
CREATE INDEX "live_session_registrations_userId_status_idx" ON "live_session_registrations"("userId", "status");

-- CreateIndex
CREATE INDEX "live_session_registrations_sessionId_status_waitlistPositio_idx" ON "live_session_registrations"("sessionId", "status", "waitlistPosition");

-- CreateIndex
CREATE UNIQUE INDEX "live_session_registrations_sessionId_userId_key" ON "live_session_registrations"("sessionId", "userId");

-- CreateIndex
CREATE INDEX "live_session_attendance_userId_status_idx" ON "live_session_attendance"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "live_session_attendance_sessionId_userId_key" ON "live_session_attendance"("sessionId", "userId");

-- CreateIndex
CREATE INDEX "live_session_resources_sessionId_kind_idx" ON "live_session_resources"("sessionId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "live_session_recordings_sessionId_key" ON "live_session_recordings"("sessionId");

-- CreateIndex
CREATE INDEX "live_session_recordings_status_publishedAt_idx" ON "live_session_recordings"("status", "publishedAt" DESC);

-- CreateIndex
CREATE INDEX "live_session_reminders_status_scheduledFor_idx" ON "live_session_reminders"("status", "scheduledFor");

-- CreateIndex
CREATE UNIQUE INDEX "live_session_reminders_sessionId_userId_kind_key" ON "live_session_reminders"("sessionId", "userId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "live_session_providers_slug_key" ON "live_session_providers"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "live_session_feedback_sessionId_userId_key" ON "live_session_feedback"("sessionId", "userId");

-- CreateIndex
CREATE INDEX "live_session_audit_logs_sessionId_createdAt_idx" ON "live_session_audit_logs"("sessionId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "live_session_audit_logs_actorId_createdAt_idx" ON "live_session_audit_logs"("actorId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "live_session_categories_slug_key" ON "live_session_categories"("slug");

-- AddForeignKey
ALTER TABLE "live_sessions" ADD CONSTRAINT "live_sessions_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "live_session_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_sessions" ADD CONSTRAINT "live_sessions_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "live_session_providers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_sessions" ADD CONSTRAINT "live_sessions_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_sessions" ADD CONSTRAINT "live_sessions_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_sessions" ADD CONSTRAINT "live_sessions_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_session_instructors" ADD CONSTRAINT "live_session_instructors_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "live_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_session_instructors" ADD CONSTRAINT "live_session_instructors_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_session_registrations" ADD CONSTRAINT "live_session_registrations_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "live_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_session_registrations" ADD CONSTRAINT "live_session_registrations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_session_attendance" ADD CONSTRAINT "live_session_attendance_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "live_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_session_attendance" ADD CONSTRAINT "live_session_attendance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_session_resources" ADD CONSTRAINT "live_session_resources_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "live_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_session_resources" ADD CONSTRAINT "live_session_resources_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_session_recordings" ADD CONSTRAINT "live_session_recordings_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "live_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_session_recordings" ADD CONSTRAINT "live_session_recordings_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_session_reminders" ADD CONSTRAINT "live_session_reminders_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "live_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_session_reminders" ADD CONSTRAINT "live_session_reminders_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "live_session_registrations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_session_reminders" ADD CONSTRAINT "live_session_reminders_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_session_feedback" ADD CONSTRAINT "live_session_feedback_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "live_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_session_feedback" ADD CONSTRAINT "live_session_feedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_session_audit_logs" ADD CONSTRAINT "live_session_audit_logs_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "live_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

