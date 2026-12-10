# Phase 13 — Instructor & Mentor Management System

Status: **implemented and tested** (full unit suite 448/448 across 30 files incl. 15 new real-DB tests, TSC clean, lint clean, E2E green across Phase 11+12+13 suites, production build passing).

"Learn the market. Master your process."

---

## 1. What Phase 13 adds

A professional instructor and mentorship layer on top of the existing course engine (Phase 04), community (Phase 10), live sessions (Phase 11), learning/gamification (Phase 12), entitlements and payments — reusing every applicable existing system:

- Instructor applications (draft→submit→review→approve/reject/withdraw) with audited admin workflow.
- Instructor profiles with admin-only verification, sanitized public pages.
- Course/lesson assignments with a scoped permission matrix on the **extended Phase 04 `CourseInstructor` table** (no duplicate).
- Instructor workspace: dashboard, assigned-student views (privacy-walled), assessment review (Phase 04 grading reuse), course questions (Phase 10 community reuse).
- Mentorship programs, applications (transactional capacity), enrollments, mentor workspace with explicit-visibility notes, educational assignments.
- Availability rules + date exceptions + appointment scheduling (UTC storage, IANA zones, transactional overlap prevention, optional Phase 11 LiveSession link).
- Student feedback with moderation; instructor teaching analytics; compensation agreement foundations (no payouts).

## 2. Existing functionality reused (nothing duplicated)

`Course`/`CourseInstructor` (extended, not rebuilt) · `Lesson`/`CourseEnrollment`/`LessonProgress` · `Quiz`/`QuizAttempt`/`QuizAnswer` + `gradeShortAnswer` (Phase 04 grading) · `CommunitySpace`/`DiscussionThread`/`DiscussionPost` (Phase 10 questions) · `LiveSession`/`LiveSessionAttendance` (Phase 11 — appointments reference sessions; no second meeting engine) · `MentorshipProgram` integration with Phase 12 goals via `MentorshipAssignment.learningGoalId` (no goal duplication) · notification engine + email infra · `AuditLog` (no separate instructor log table) · Phase 05 `Payment`/`Subscription`/`Entitlement` for eligibility and compensation sources · RBAC role hierarchy (the `MENTOR` role already existed; three new permissions added).

## 3. New models (15 tables)

`InstructorProfile`, `InstructorApplication`, `InstructorAvailability`, `InstructorAvailabilityException`, `InstructorAppointment`, `MentorshipProgram`, `MentorshipProgramMentor`, `MentorshipApplication`, `MentorshipEnrollment`, `MentorshipNote`, `MentorshipAssignment`, `InstructorFeedback`, `InstructorCompensationAgreement`, `InstructorCompensationRecord`, `InstructorLessonAssignment`. Extended: `CourseInstructor` gained `role` (LEAD/SUPPORTING), `permissions` (the 10 scoped keys), `status` (ACTIVE/SUSPENDED/ENDED), `responsibilities`, `startsAt/endsAt`, `assignedById`.

Migration: `20261202100000_phase13_instructor_mentor`. Verification is modeled as fields on `InstructorProfile` (`verified`, `verifiedAt`, `verifiedById`, `verificationNote`) rather than a separate table — one authoritative badge state.

## 4. Architecture

```
src/modules/instructors/
  applications.ts   application state machine, approval provisioning, profiles, verification, public view
  assignments.ts    course/lesson assignments, permission matrix (server-checked), history
  workspace.ts      instructor dashboard, assigned students, course questions
  analytics.ts      teaching analytics (actions vs outcomes, real aggregates)
  compensation.ts   agreements + calculation records (financial-admin only)
  actions.ts        student/instructor server actions
src/modules/mentorship/
  programs.ts       program CRUD/lifecycle, applications, transactional enrollment (FOR UPDATE capacity)
  workspace.ts      participants, notes (explicit visibility), assignments, feedback + moderation
  appointments.ts   availability rules/exceptions, slot computation (zone-safe), booking/cancel/reschedule
  admin-actions.ts  admin + mentor server actions
src/modules/mentorship/actions.ts   student mentorship actions
src/components/instructors/admin-controls.tsx   client islands (review, verification, assignment matrix, notes, booking, availability editor, feedback, agreements)
```

Routes — admin: `/admin/instructors` (+ `/applications`, `/[id]`, `/assignments`, `/analytics`, `/settings`), `/admin/mentorship` (+ `/programs`, `/applications`, `/appointments`, `/agreements`). Student: `/dashboard/instructors` (+ `/[slug]`), `/dashboard/mentorship` (+ `/[slug]`, `/applications`, `/my-programs`, `/sessions`), `/dashboard/teaching/apply`. Instructor: existing `/instructor` dashboard refreshed with mentorship/questions/appointment panels; new `/profile`, `/students/[id]`, `/questions`, `/mentorship`, `/availability`, `/analytics`, `/settings`. Navigation: sidebar groups for Mentorship + Instructors, admin nav entries — no duplicates.

## 5. Roles and permissions

Role hierarchy unchanged (`STUDENT < MEMBER < MENTOR < INSTRUCTOR < MODERATOR < ADMIN < SUPER_ADMIN`). New permission keys: `instructors:manage`, `mentorship:manage`, `compensation:manage` (ADMIN+). Per-course assignment permissions (checked server-side via `hasAssignmentPermission`, role defaults for LEAD/SUPPORTING): VIEW_COURSE, EDIT_COURSE, MANAGE_CURRICULUM, MANAGE_LESSONS, PUBLISH_CONTENT, VIEW_ENROLLED_STUDENTS, REVIEW_ASSESSMENTS, ANSWER_COURSE_QUESTIONS, MODERATE_COURSE_DISCUSSIONS, MANAGE_COURSE_LIVE_SESSIONS. Instructors can never touch membership pricing, payment provider settings, system roles, global permissions, or other instructors' assignments — those surfaces simply do not exist in their scope.

## 6. Instructor onboarding workflow

Apply (`/dashboard/teaching/apply`: draft save or submit; https-only links; validation 3-120/50-4000 etc.) → admin review (`/admin/instructors/applications` + `/[id]` detail): start_review / request_info / approve / reject(reason ≥10 chars). Transitions are state-machine enforced; final states are read-only; the applicant can NEVER decide their own application (denied + `instructors.application.selfDecisionDenied` audit entry). Approval provisions: role → INSTRUCTOR, plus a DRAFT `InstructorProfile` (visibility PUBLIC-ready, verified=false). Verification is a separate admin action with a mandatory note — self-verification is denied and audited. Public pages state that verification is not a claim of licensure or performance.

## 7. Course assignments

Admin assigns instructors (role, optional explicit permission set, responsibilities, start/end dates). `CourseInstructor` rows are unique per (course, user); re-assignment after ENDED re-activates. Lesson-level scoping via `InstructorLessonAssignment` (unique per assignment+lesson, lesson must belong to the course). Status changes (suspend/reactivate/end) and removals are audited; suspension revokes all scoped permissions immediately.

## 8. Assigned-student views and privacy

Instructors see only enrollments in their assigned courses and only course-learning fields: enrollment status/progress, lesson completion, quiz attempts/scores **only with REVIEW_ASSESSMENTS**, achievements, course-scoped learning goals, and their own prior feedback. Journals, AI journal conversations, broker credentials, payment records and unrelated private data are structurally absent from every query (select-level exclusion, not filtering). Grading keys never leave the server.

## 9. Mentorship workflow

Programs (6 types, 8 statuses, capacity/deadline/eligibility/membership plan reference/price reference) are admin-managed with transition rules; mentors are assigned per program (lead flag). Students browse open programs, apply once per program (withdrawn/rejected/waitlisted rows may re-apply), track status, and get notifications. **Accept is transactional**: the program row is locked with `SELECT … FOR UPDATE` inside the accept transaction, capacity re-checked, enrollment upserted, and the program auto-closes at capacity — a 3-way concurrent accept race was reproduced in tests and now yields exactly 1 enrollment. Membership requirements are checked against real Phase 05 subscription/entitlement rows at accept time. Only ACCEPTED applicants become participants.

## 10. Notes, assignments, feedback

`MentorshipNote.visibility` ∈ MENTOR_PRIVATE / STUDENT_VISIBLE / ADMIN_VISIBLE — enforced **in the query** per viewer role (never client-side); edits record `editedAt`/`editedById`; every create/edit is audited. Students never see private or admin-only notes (tested). `MentorshipAssignment` (ASSIGNED→IN_PROGRESS→SUBMITTED→REVIEWED→COMPLETED/OVERDUE) supports student submission and mentor review with feedback notifications, and optionally links a Phase 12 learning goal. `InstructorFeedback` (4 ratings 1-5 + comment) requires real participation (enrollment check), allows one submission per experience (explicit check — the unique index alone is defeated by SQL NULL semantics, which the tests caught), starts PENDING, is published only on APPROVED moderation, and removal is audited. Public display is anonymous.

## 11. Appointment scheduling

Mentors configure weekly rules (weekday, HH:MM window, slot minutes, buffer, min notice, max window, IANA timezone) plus date exceptions (blackout or custom hours). Slots are computed in the mentor's zone (DST-safe offset probe) and surfaced as UTC instants. Booking validates: alignment, notice window, mentor overlap (with buffer), student double-booking — all **inside the transaction** so concurrent bookings cannot double-book. Students cancel until 12h before start and may request reschedules (re-validated); mentors confirm/reject/complete/no-show/cancel. Statuses: REQUESTED/CONFIRMED/RESCHEDULED/COMPLETED/CANCELLED/NO_SHOW. `liveSessionId` optionally references a Phase 11 session for the meeting link — no new video engine.

## 12. Analytics calculations

`getTeachingAnalytics` computes, for a window (default 30 days), from real records only: assigned courses; active/completed students + completion rate; lesson completions; assessments (graded by me, submissions, average score, pass rate); questions (total threads, answered by me, response rate); live sessions hosted + attendance; mentorship (programs, participants, assignments created, completed appointments); approved feedback average. Instructor ACTIONS and student OUTCOMES are reported as separate groups; the UI labels pass rates and feedback as signals, never a teaching-quality score. Trading profits, balances, volume and trade counts are absent by construction.

## 13. Compensation agreements

Configuration + calculation records only (`compensation:manage`, ADMIN+; instructors have no management access — they can read their own derived monthly earnings statement only). Types: FIXED_PER_COURSE/SESSION/PROGRAM, REVENUE_SHARE (1-100 integer %), CUSTOM (documented terms). Money in integer minor units. Activation requires a financial admin different from the instructor. `recomputeCompensationRecords` derives records **only from SUCCEEDED Phase 05 payments** within the effective window (PENDING/FAILED/ABANDONED never count; REFUND records are negative; unique per source). **No payout execution, no bank credential storage.**

## 14. Notifications

Reused engine (in-app; email rides the existing configured provider). Triggers: application submitted/reviewed/decided, instructor approved, course assigned, assignment updated, mentorship application submitted/decided, program transitions (active participants), appointment requested/confirmed/cancelled/completed/reschedule, assignment created/submitted/reviewed, notes shared student-visible. Failures are caught and logged — they never break the primary flow.

## 15. Environment variables

None required beyond the existing set (`DATABASE_URL`, `AUTH_SECRET`, optional email/AI provider settings). No new services.

## 16. Testing report (actual runs)

- `tests/unit/instructors-db.test.ts` (15, real DB): application draft→submit→approve with role+profile provisioning; self-approval denial (audited); final-state locking + rejection reason requirement; verification permission/self-denial + audit; public-profile sanitization (no email leakage) and unpublished hiding; assignment permission matrix + lesson scoping + unauthorized management denial; assigned-student access incl. scoped score hiding and stranger denial; mentorship apply dedupe; **capacity race** (3 concurrent accepts on capacity 1 → exactly 1 enrollment); decision audit; status transition enforcement; note visibility per viewer (student sees only student-visible; stranger denied; edit-by-stranger denied; writes audited); assignment lifecycle (student submit → mentor review → REVIEWED; stranger denial); availability slot computation + booking + overlap prevention + completion + cutoff/foreign-action denial + blackout + notifications; feedback eligibility/self/duplicate/moderation/anonymous-publication; compensation financial-admin-only + verified-payment records + negative refunds + instructor access denial.
- `tests/e2e/instructors.spec.ts` (4): teaching application form render; instructor directory + mentorship catalog + applications + sessions honest states; admin consoles render (instructors, applications, assignments, mentorship, programs, agreements); unauthenticated redirects.
- Regression: full suite 448/448 (30 files — includes Phase 11/12 suites); combined E2E battery (Phase 11+12+13) run in one pass.

## 17. Known limitations (honest)

- Compensation is configuration + records only — no payout execution, no invoice generation, no bank details. Instructors can read their own derived monthly statement (`/instructor/earnings`); a statement is not an invoice and never moves funds.
- Fixed-type agreements do not auto-create records per completion (revenue-share recomputation is implemented; fixed amounts are held on the agreement).
- Availability supports weekly templates + single-date exceptions; recurring multi-week exception patterns are future work.
- Instructor analytics surface is a fixed 30-day window (date-range filters listed as future polish).
- Lesson-level assignments enforce VIEW scope via the permission matrix; per-lesson UI editing inside the course editor is not wired yet.
- Appointment reschedule reuses the same slot validation as booking but does not yet notify with proposed-times UI (mentor confirms the new time in the workspace).
- Supporting-document upload reuses the existing attachment storage contract; no dedicated document-review UI beyond the application detail page (URLs listed).
