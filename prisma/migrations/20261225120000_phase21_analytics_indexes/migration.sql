-- CreateIndex
CREATE INDEX "student_activities_createdAt_idx" ON "student_activities"("createdAt");

-- CreateIndex
CREATE INDEX "study_sessions_startedAt_idx" ON "study_sessions"("startedAt");

-- CreateIndex
CREATE INDEX "study_sessions_relatedCourseId_startedAt_idx" ON "study_sessions"("relatedCourseId", "startedAt");

-- CreateIndex
CREATE INDEX "course_enrollments_enrolledAt_idx" ON "course_enrollments"("enrolledAt");

-- CreateIndex
CREATE INDEX "course_enrollments_status_completedAt_idx" ON "course_enrollments"("status", "completedAt");

-- CreateIndex
CREATE INDEX "lesson_progress_status_completedAt_idx" ON "lesson_progress"("status", "completedAt");

-- CreateIndex
CREATE INDEX "lesson_progress_lastViewedAt_idx" ON "lesson_progress"("lastViewedAt");

-- CreateIndex
CREATE INDEX "quiz_attempts_submittedAt_idx" ON "quiz_attempts"("submittedAt");

-- CreateIndex
CREATE INDEX "subscriptions_createdAt_idx" ON "subscriptions"("createdAt");

-- CreateIndex
CREATE INDEX "subscriptions_cancelledAt_idx" ON "subscriptions"("cancelledAt");

-- CreateIndex
CREATE INDEX "subscriptions_expiredAt_idx" ON "subscriptions"("expiredAt");

-- CreateIndex
CREATE INDEX "subscriptions_status_planId_idx" ON "subscriptions"("status", "planId");

-- CreateIndex
CREATE INDEX "payments_createdAt_status_idx" ON "payments"("createdAt", "status");

-- CreateIndex
CREATE INDEX "refunds_createdAt_status_idx" ON "refunds"("createdAt", "status");
