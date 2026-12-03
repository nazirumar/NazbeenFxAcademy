-- CreateEnum
CREATE TYPE "InstructorVisibility" AS ENUM ('PUBLIC', 'LINK_ONLY', 'PRIVATE');

-- CreateEnum
CREATE TYPE "InstructorProfileStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "InstructorApplicationStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'MORE_INFORMATION_REQUIRED', 'APPROVED', 'REJECTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "AvailabilityExceptionKind" AS ENUM ('UNAVAILABLE', 'CUSTOM_HOURS');

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('REQUESTED', 'CONFIRMED', 'RESCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "MentorshipProgramType" AS ENUM ('INDIVIDUAL', 'GROUP', 'COURSE_BASED', 'SHORT_TERM', 'STRUCTURED_LEARNING', 'STRATEGY_DEVELOPMENT');

-- CreateEnum
CREATE TYPE "MentorshipProgramStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'APPLICATION_OPEN', 'APPLICATION_CLOSED', 'ACTIVE', 'COMPLETED', 'CANCELLED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "MentorshipApplicationStatus" AS ENUM ('APPLIED', 'UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'WAITLISTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "MentorshipEnrollmentStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'LEFT');

-- CreateEnum
CREATE TYPE "NoteVisibility" AS ENUM ('MENTOR_PRIVATE', 'STUDENT_VISIBLE', 'ADMIN_VISIBLE');

-- CreateEnum
CREATE TYPE "MentorshipAssignmentStatus" AS ENUM ('ASSIGNED', 'IN_PROGRESS', 'SUBMITTED', 'REVIEWED', 'COMPLETED', 'OVERDUE');

-- CreateEnum
CREATE TYPE "FeedbackExperience" AS ENUM ('COURSE', 'PROGRAM');

-- CreateEnum
CREATE TYPE "FeedbackStatus" AS ENUM ('PENDING', 'APPROVED', 'REMOVED');

-- CreateEnum
CREATE TYPE "CompensationType" AS ENUM ('FIXED_PER_COURSE', 'FIXED_PER_SESSION', 'FIXED_PER_PROGRAM', 'REVENUE_SHARE', 'CUSTOM');

-- CreateEnum
CREATE TYPE "CompensationStatus" AS ENUM ('DRAFT', 'ACTIVE', 'SUSPENDED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "CompensationSourceType" AS ENUM ('PAYMENT', 'REFUND', 'CHARGEBACK', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "CourseInstructorRole" AS ENUM ('LEAD', 'SUPPORTING');

-- CreateEnum
CREATE TYPE "CourseInstructorStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'ENDED');

-- AlterTable
ALTER TABLE "course_instructors" ADD COLUMN     "assignedById" TEXT,
ADD COLUMN     "endsAt" TIMESTAMP(3),
ADD COLUMN     "permissions" JSONB,
ADD COLUMN     "responsibilities" TEXT,
ADD COLUMN     "role" "CourseInstructorRole" NOT NULL DEFAULT 'LEAD',
ADD COLUMN     "startsAt" TIMESTAMP(3),
ADD COLUMN     "status" "CourseInstructorStatus" NOT NULL DEFAULT 'ACTIVE';

-- CreateTable
CREATE TABLE "instructor_profiles" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "headline" TEXT,
    "biography" TEXT NOT NULL,
    "expertise" TEXT[],
    "teachingSubjects" TEXT[],
    "experienceNote" TEXT,
    "qualifications" TEXT[],
    "certifications" TEXT[],
    "links" JSONB,
    "contactPreference" TEXT NOT NULL DEFAULT 'NONE',
    "avatarUrl" TEXT,
    "visibility" "InstructorVisibility" NOT NULL DEFAULT 'PRIVATE',
    "status" "InstructorProfileStatus" NOT NULL DEFAULT 'DRAFT',
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "verifiedAt" TIMESTAMP(3),
    "verifiedById" TEXT,
    "verificationNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "instructor_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instructor_applications" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "biography" TEXT NOT NULL,
    "forexExperience" TEXT NOT NULL,
    "expertise" TEXT NOT NULL,
    "qualifications" TEXT NOT NULL,
    "certifications" TEXT,
    "teachingYears" INTEGER,
    "portfolioUrl" TEXT,
    "websiteUrl" TEXT,
    "sampleUrl" TEXT,
    "availability" TEXT,
    "documents" JSONB,
    "status" "InstructorApplicationStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedAt" TIMESTAMP(3),
    "reviewNotes" TEXT,
    "requestedInfo" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "instructor_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instructor_availability" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "slotMinutes" INTEGER NOT NULL DEFAULT 30,
    "bufferMinutes" INTEGER NOT NULL DEFAULT 0,
    "minNoticeHours" INTEGER NOT NULL DEFAULT 24,
    "maxWindowDays" INTEGER NOT NULL DEFAULT 30,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "instructor_availability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instructor_availability_exceptions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "kind" "AvailabilityExceptionKind" NOT NULL DEFAULT 'UNAVAILABLE',
    "startTime" TEXT,
    "endTime" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "instructor_availability_exceptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instructor_appointments" (
    "id" TEXT NOT NULL,
    "mentorId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "programId" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "topic" TEXT NOT NULL,
    "studentNote" TEXT,
    "mentorNote" TEXT,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'REQUESTED',
    "cancellationReason" TEXT,
    "liveSessionId" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "instructor_appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mentorship_programs" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "objectives" TEXT NOT NULL,
    "type" "MentorshipProgramType" NOT NULL,
    "durationWeeks" INTEGER,
    "maxParticipants" INTEGER,
    "applicationDeadline" TIMESTAMP(3),
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "scheduleNote" TEXT,
    "eligibilityNote" TEXT,
    "membershipPlanSlug" TEXT,
    "priceReferenceMinor" INTEGER,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "status" "MentorshipProgramStatus" NOT NULL DEFAULT 'DRAFT',
    "isPublic" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mentorship_programs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mentorship_program_mentors" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "mentorId" TEXT NOT NULL,
    "isLead" BOOLEAN NOT NULL DEFAULT false,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mentorship_program_mentors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mentorship_applications" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "motivation" TEXT NOT NULL,
    "experience" TEXT,
    "status" "MentorshipApplicationStatus" NOT NULL DEFAULT 'APPLIED',
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mentorship_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mentorship_enrollments" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mentorId" TEXT,
    "applicationId" TEXT,
    "status" "MentorshipEnrollmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "mentorship_enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mentorship_notes" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "visibility" "NoteVisibility" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "editedAt" TIMESTAMP(3),
    "editedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mentorship_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mentorship_assignments" (
    "id" TEXT NOT NULL,
    "programId" TEXT,
    "mentorId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "instructions" TEXT NOT NULL,
    "refType" TEXT,
    "refId" TEXT,
    "refTitle" TEXT,
    "learningGoalId" TEXT,
    "dueDate" TIMESTAMP(3),
    "status" "MentorshipAssignmentStatus" NOT NULL DEFAULT 'ASSIGNED',
    "submissionNote" TEXT,
    "feedback" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mentorship_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instructor_feedback" (
    "id" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "instructorId" TEXT NOT NULL,
    "experienceType" "FeedbackExperience" NOT NULL DEFAULT 'COURSE',
    "courseId" TEXT,
    "programId" TEXT,
    "clarity" INTEGER NOT NULL,
    "helpfulness" INTEGER NOT NULL,
    "organization" INTEGER NOT NULL,
    "responsiveness" INTEGER NOT NULL,
    "comment" TEXT NOT NULL,
    "status" "FeedbackStatus" NOT NULL DEFAULT 'PENDING',
    "decidedById" TEXT,
    "moderationNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "instructor_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instructor_compensation_agreements" (
    "id" TEXT NOT NULL,
    "instructorId" TEXT NOT NULL,
    "type" "CompensationType" NOT NULL,
    "courseId" TEXT,
    "programId" TEXT,
    "fixedAmountMinor" INTEGER,
    "percentage" INTEGER,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveTo" TIMESTAMP(3),
    "status" "CompensationStatus" NOT NULL DEFAULT 'DRAFT',
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "instructor_compensation_agreements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instructor_compensation_records" (
    "id" TEXT NOT NULL,
    "agreementId" TEXT NOT NULL,
    "sourceType" "CompensationSourceType" NOT NULL,
    "sourceId" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "note" TEXT,
    "computedById" TEXT,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "instructor_compensation_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instructor_lesson_assignments" (
    "id" TEXT NOT NULL,
    "courseInstructorId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "instructor_lesson_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "instructor_profiles_userId_key" ON "instructor_profiles"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "instructor_profiles_slug_key" ON "instructor_profiles"("slug");

-- CreateIndex
CREATE INDEX "instructor_applications_status_submittedAt_idx" ON "instructor_applications"("status", "submittedAt" DESC);

-- CreateIndex
CREATE INDEX "instructor_applications_userId_status_idx" ON "instructor_applications"("userId", "status");

-- CreateIndex
CREATE INDEX "instructor_availability_userId_isActive_idx" ON "instructor_availability"("userId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "instructor_availability_userId_weekday_startTime_endTime_key" ON "instructor_availability"("userId", "weekday", "startTime", "endTime");

-- CreateIndex
CREATE UNIQUE INDEX "instructor_availability_exceptions_userId_date_key" ON "instructor_availability_exceptions"("userId", "date");

-- CreateIndex
CREATE INDEX "instructor_appointments_mentorId_startsAt_idx" ON "instructor_appointments"("mentorId", "startsAt");

-- CreateIndex
CREATE INDEX "instructor_appointments_studentId_startsAt_idx" ON "instructor_appointments"("studentId", "startsAt");

-- CreateIndex
CREATE INDEX "instructor_appointments_status_idx" ON "instructor_appointments"("status");

-- CreateIndex
CREATE UNIQUE INDEX "mentorship_programs_slug_key" ON "mentorship_programs"("slug");

-- CreateIndex
CREATE INDEX "mentorship_programs_status_isPublic_idx" ON "mentorship_programs"("status", "isPublic");

-- CreateIndex
CREATE INDEX "mentorship_program_mentors_mentorId_idx" ON "mentorship_program_mentors"("mentorId");

-- CreateIndex
CREATE UNIQUE INDEX "mentorship_program_mentors_programId_mentorId_key" ON "mentorship_program_mentors"("programId", "mentorId");

-- CreateIndex
CREATE INDEX "mentorship_applications_status_idx" ON "mentorship_applications"("status");

-- CreateIndex
CREATE UNIQUE INDEX "mentorship_applications_programId_userId_key" ON "mentorship_applications"("programId", "userId");

-- CreateIndex
CREATE INDEX "mentorship_enrollments_userId_idx" ON "mentorship_enrollments"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "mentorship_enrollments_programId_userId_key" ON "mentorship_enrollments"("programId", "userId");

-- CreateIndex
CREATE INDEX "mentorship_notes_programId_studentId_visibility_idx" ON "mentorship_notes"("programId", "studentId", "visibility");

-- CreateIndex
CREATE INDEX "mentorship_assignments_studentId_status_idx" ON "mentorship_assignments"("studentId", "status");

-- CreateIndex
CREATE INDEX "mentorship_assignments_mentorId_idx" ON "mentorship_assignments"("mentorId");

-- CreateIndex
CREATE INDEX "instructor_feedback_instructorId_status_idx" ON "instructor_feedback"("instructorId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "instructor_feedback_authorId_instructorId_experienceType_co_key" ON "instructor_feedback"("authorId", "instructorId", "experienceType", "courseId", "programId");

-- CreateIndex
CREATE INDEX "instructor_compensation_agreements_instructorId_status_idx" ON "instructor_compensation_agreements"("instructorId", "status");

-- CreateIndex
CREATE INDEX "instructor_compensation_records_agreementId_idx" ON "instructor_compensation_records"("agreementId");

-- CreateIndex
CREATE UNIQUE INDEX "instructor_compensation_records_agreementId_sourceType_sour_key" ON "instructor_compensation_records"("agreementId", "sourceType", "sourceId");

-- CreateIndex
CREATE INDEX "instructor_lesson_assignments_lessonId_idx" ON "instructor_lesson_assignments"("lessonId");

-- CreateIndex
CREATE UNIQUE INDEX "instructor_lesson_assignments_courseInstructorId_lessonId_key" ON "instructor_lesson_assignments"("courseInstructorId", "lessonId");

-- AddForeignKey
ALTER TABLE "course_instructors" ADD CONSTRAINT "course_instructors_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_profiles" ADD CONSTRAINT "instructor_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_profiles" ADD CONSTRAINT "instructor_profiles_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_applications" ADD CONSTRAINT "instructor_applications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_applications" ADD CONSTRAINT "instructor_applications_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_availability" ADD CONSTRAINT "instructor_availability_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_availability_exceptions" ADD CONSTRAINT "instructor_availability_exceptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_appointments" ADD CONSTRAINT "instructor_appointments_mentorId_fkey" FOREIGN KEY ("mentorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_appointments" ADD CONSTRAINT "instructor_appointments_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_appointments" ADD CONSTRAINT "instructor_appointments_programId_fkey" FOREIGN KEY ("programId") REFERENCES "mentorship_programs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mentorship_program_mentors" ADD CONSTRAINT "mentorship_program_mentors_programId_fkey" FOREIGN KEY ("programId") REFERENCES "mentorship_programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mentorship_program_mentors" ADD CONSTRAINT "mentorship_program_mentors_mentorId_fkey" FOREIGN KEY ("mentorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mentorship_applications" ADD CONSTRAINT "mentorship_applications_programId_fkey" FOREIGN KEY ("programId") REFERENCES "mentorship_programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mentorship_applications" ADD CONSTRAINT "mentorship_applications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mentorship_applications" ADD CONSTRAINT "mentorship_applications_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mentorship_enrollments" ADD CONSTRAINT "mentorship_enrollments_programId_fkey" FOREIGN KEY ("programId") REFERENCES "mentorship_programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mentorship_enrollments" ADD CONSTRAINT "mentorship_enrollments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mentorship_enrollments" ADD CONSTRAINT "mentorship_enrollments_mentorId_fkey" FOREIGN KEY ("mentorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mentorship_notes" ADD CONSTRAINT "mentorship_notes_programId_fkey" FOREIGN KEY ("programId") REFERENCES "mentorship_programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mentorship_notes" ADD CONSTRAINT "mentorship_notes_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mentorship_notes" ADD CONSTRAINT "mentorship_notes_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mentorship_notes" ADD CONSTRAINT "mentorship_notes_editedById_fkey" FOREIGN KEY ("editedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mentorship_assignments" ADD CONSTRAINT "mentorship_assignments_programId_fkey" FOREIGN KEY ("programId") REFERENCES "mentorship_programs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mentorship_assignments" ADD CONSTRAINT "mentorship_assignments_mentorId_fkey" FOREIGN KEY ("mentorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mentorship_assignments" ADD CONSTRAINT "mentorship_assignments_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_feedback" ADD CONSTRAINT "instructor_feedback_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_feedback" ADD CONSTRAINT "instructor_feedback_instructorId_fkey" FOREIGN KEY ("instructorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_feedback" ADD CONSTRAINT "instructor_feedback_programId_fkey" FOREIGN KEY ("programId") REFERENCES "mentorship_programs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_compensation_agreements" ADD CONSTRAINT "instructor_compensation_agreements_instructorId_fkey" FOREIGN KEY ("instructorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_compensation_agreements" ADD CONSTRAINT "instructor_compensation_agreements_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_compensation_records" ADD CONSTRAINT "instructor_compensation_records_agreementId_fkey" FOREIGN KEY ("agreementId") REFERENCES "instructor_compensation_agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_lesson_assignments" ADD CONSTRAINT "instructor_lesson_assignments_courseInstructorId_fkey" FOREIGN KEY ("courseInstructorId") REFERENCES "course_instructors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_lesson_assignments" ADD CONSTRAINT "instructor_lesson_assignments_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

