# Phase 12 — Personalized Learning Paths, Student Progress & Gamification

Status: **implemented and tested** (full unit suite 433/433 across 29 files, TSC clean, lint clean, production build passing, E2E `tests/e2e/learning.spec.ts` + regression-verified Phase 11 suite).

"Learn the market. Master your process."

---

## 1. What Phase 12 adds

A structured, measurable, personalized learning journey on top of the existing course engine (Phase 04), quizzes, AI tutor (Phase 09), notifications and entitlements — without duplicating any existing system:

- **Learning path engine** extending the Phase 04 `LearningPath`: ordered stages, required/optional items (COURSE / LESSON / QUIZ / ACTIVITY), strict prerequisites, publish/archive with revision counters.
- **Progress tracking** computed from source records — never cached per-item rows, so curriculum edits can never destroy student progress.
- **Evidence-based skills & mastery** (11-skill Forex framework).
- **XP ledger** (append-only, idempotent) with configurable rules; learning-only rewards by construction.
- **Achievements** with declarative criteria (no arbitrary code).
- **Deterministic study streaks** (timezone/DST-safe).
- **Typed learning goals** extending the Phase 03 `LearningGoal`.
- **Deterministic recommendations** from real records + optional AI explanations via the existing provider adapter.
- **Analytics** computed from real records only.

## 2. Existing models reused (no duplicates created)

`LearningPath` (extended), `LearningGoal` (extended), `CourseEnrollment` (course completion source), `LessonProgress` (lesson completion source), `Quiz`/`QuizAttempt` (assessment evidence), `StudySession` (server-clamped study time → ACTIVITY items + streaks), `StudentActivity` (activity feed, weekly/monthly analytics), `Notification`, `AuditLog`, `UserPreference.timezone` (streak day boundaries), `Profile`, `Entitlement`/subscription engine (Phase 05 gates).

## 3. New models

`LearningPathStage`, `LearningPathItem`, `LearningPathEnrollment` (unique user+path), `Skill`, `StudentSkill` (unique user+skill), `SkillAssessment` (unique user+skill+type+source), `XPRule` (unique eventType), `XPTransaction` (unique `idempotencyKey`), `Achievement`, `StudentAchievement` (unique user+achievement), `StudentStreak` (cache + recalculation), `LearningRecommendation` (unique user+kind+refType+refId). `LearningPath` gained `published` + `publishedRevision`; `LearningGoal` gained `goalType`, `refType/refId`, `targetValue`, `currentValue`; `GoalStatus` gained PAUSED/CANCELLED/EXPIRED.

Migrations: `20261202090000_phase12_learning` (12 tables + data migration of the legacy `LearningPathCourse` rows into a default stage per path — the legacy model is kept untouched for Phase 04 compatibility), `20261202091000_phase12_path_published`.

## 4. Architecture

```
src/modules/learning/
  xp.ts             configurable rules, idempotent award, compensating reversals, admin adjustments
  paths.ts          admin CRUD, stages/items, enrollment (SELF/ADMIN/AUTO), roadmap progress computation
  skills.ts         evidence ladder, automatic recompute, instructor reviews (audited)
  streaks-core.ts   PURE deterministic streak math (timezone/DST/dedup) — unit-tested
  streaks.ts        source-event collection + cached StudentStreak
  achievements.ts   declarative criteria evaluation, unique awards, metric snapshots
  goals.ts          typed goals, progress from real events, lifecycle
  recommendations.ts deterministic evidence-based rules, dedupe, lifecycle
  analytics.ts      real aggregates (courses/lessons/quizzes/study time/streaks/XP/skills/goals)
  explain.ts        OPTIONAL AI explanations via lib/ai/provider (honest fallback)
  actions.ts        student server actions; admin-actions.ts (audited admin/instructor actions)
```

Routes — student: `/dashboard/learning` (hub + recommendations + enrollments), `/roadmap`, `/skills`, `/achievements`, `/points`, `/streaks`, `/goals`, `/analytics`, `/settings`. Admin: `/admin/learning` + `/paths`, `/skills`, `/milestones`, `/achievements`, `/xp-rules`, `/goals`, `/progress`, `/settings` (+ `POST /api/admin/learning/adjust-xp`). Navigation: a "My Learning" sidebar group and an admin "Learning" entry — no duplicates.

## 5. Progress calculation rules (documented, deterministic)

- **Course progress** (Phase 04 engine, reused): completed REQUIRED published lessons / total required lessons; a course is COMPLETED when all required lessons are done and quiz gates pass.
- **Path progress**: completed required items / all required items across stages.
  - COURSE item complete ⇔ `CourseEnrollment.status = COMPLETED` with `completedAt`.
  - LESSON item ⇔ `LessonProgress.status = COMPLETED`.
  - QUIZ item ⇔ at least one passed `QuizAttempt`.
  - ACTIVITY item ⇔ sum of `StudySession.durationSeconds` (server-clamped data) for the anchor course since enrollment ≥ `minStudySeconds`.
- **Stage gating**: strictly sequential — a stage is LOCKED until every required item of the previous stage is complete; locked stages display that prerequisite explicitly.
- **Path completion** marks the enrollment COMPLETED and awards milestone XP exactly once.
- Opening content alone never completes anything; there is no per-item cache to drift.

## 6. Skill mastery rules

Ladder `NOT_STARTED → LEARNING → PRACTISING → DEVELOPING → DEMONSTRATED`, recomputed from stored evidence on every new evidence event:

- LEARNING — ≥1 related lesson completed; PRACTISING — ≥ `lessonsRequired` related lessons.
- DEVELOPING — ≥1 related quiz pass at ≥ `passThresholdPercent`.
- DEMONSTRATED — ≥ `quizzesRequired` qualifying passes (+1 extra when `repeatEvidenceRequired`), and instructor verification where `instructorVerificationRequired`.
- Relations between skills and content are deterministic keyword matches (skill name/category vs lesson/quiz/course titles).
- Instructor/admin reviews set levels directly with required notes, write a `SkillAssessment` + platform audit entry, and pin `instructorVerified` until STRONGER automatic evidence supersedes it.
- Every level renders with a human-readable "why this level" evidence summary. Watching a lesson alone never grants mastery.

## 7. XP reward rules (seeded defaults, admin-configurable)

LESSON_COMPLETED 10 · QUIZ_PASSED 20 · MODULE_COMPLETED 30 · PATH_STAGE_COMPLETED 50 · COURSE_COMPLETED 100 · GOAL_COMPLETED 25 · PATH_COMPLETED 150. Rules live in `XPRule` (unique per event type) and are editable at `/admin/learning/xp-rules`. The event enum cannot express deposits, profits, volume, leverage, trade counts or balances — risky behaviour cannot be rewarded by configuration.

**Ledger integrity**: every award carries `idempotencyKey = eventType:sourceId:userId` with a unique constraint — retries and concurrent calls resolve to one row (verified with parallel-award tests). Corrections create compensating `REVERSAL` rows referencing the original; rows are never edited or deleted. Admin adjustments require a reason and are mirrored to the platform audit log. Totals are integer `SUM`s over the ledger.

## 8. Achievement criteria

Declarative `{ metric, threshold }` only — metrics: `lessonsCompleted`, `quizzesPassed`, `coursesCompleted`, `streakDays`, `goalsCompleted`, `pathsEnrolled`, `riskLessonsCompleted` (risk lessons = completed lessons with risk-keyword titles/courses/categories). Evaluation runs server-side after learning events and on the achievements page; awards dedupe via unique (user, achievement); `earnedAt` immutable; a `progressSnapshot` records the provenance metric. Locked achievements show honest per-metric progress bars. Seeded set: First Steps, Knowledge Builder, Quiz Champion, Consistent Learner, Course Completer, Risk Management Student, Learning Path Explorer, Study Goal Achiever.

## 9. Streak calculation

A qualifying day contains ≥1 of: `LESSON_COMPLETED` activity, passed quiz submission, or a `StudySession` ≥ 15 minutes (server-clamped data). Day keys come from `Intl.DateTimeFormat` in the student's profile timezone (`UserPreference.timezone`) — midnight boundaries and DST are handled by the platform calendar (unit-tested across timezones and the US spring-forward shift). Duplicates collapse per day; late-arriving records are absorbed because streaks are always recomputed from source events (365-day lookback) and cached in `StudentStreak`. The current streak survives through the day after the last qualifying day. No streak-protection gimmicks; the UI explicitly discourages unhealthy volume.

## 10. Goals

Types: STUDY_DAYS_PER_WEEK, LESSONS_PER_WEEK, MINUTES_PER_DAY, COMPLETE_COURSE_BY_DATE, COMPLETE_PATH, IMPROVE_QUIZ_PERFORMANCE, PRACTISE_SKILL (course/path/skill refs where meaningful; target dates for dated goals). Progress derives from one authoritative source per type (activity feed, streak calendar, study minutes, enrollments, quiz passes, mastery rank) — the same activity cannot be double-counted. Refresh recomputes and completes the goal once (idempotent XP + notification). PAUSED/CANCELLED/EXPIRED lifecycle; dated course goals auto-expire. Goal reminders ride the existing notification engine.

## 11. Recommendation engine

Deterministic rules over real records only: RETRY_FAILED_QUIZ (submitted failed attempt with no later pass — the reason cites the actual score context), CONTINUE_PATH (next incomplete required item in an active path, naming the stage), REVIEW_PREREQUISITE, SKILL_PRACTICE (evidence-backed LEARNING/PRACTISING states). Unique (user, kind, refType, refId) prevents duplicates; OPEN rows older than 21 days auto-dismiss; students can mark done or dismiss. If evidence does not exist, no recommendation is created — weaknesses are never invented. AI (Phase 09 provider adapter) only EXPLAINS existing recommendations using verified facts passed as fixed context; without a configured provider every call returns an honest fallback and the dashboard remains fully functional.

## 12. Permissions & security

RBAC: `learning-paths:manage` (existing catalog permission) gates all path/skill/achievement/XP-rule administration; admin console additionally guarded by `requireMinimumRole("ADMIN")`. Students can never self-award XP, unlock achievements, change mastery, edit transactions, or touch another student's data (service-level ownership checks + tested). Quiz/lesson completion, XP, evidence and streaks flow only through server-side services fed by server-validated events. Instructor reviews require staff role + notes and are audited. Zod validates student actions; rate limits apply to mutations and AI calls; all privileged changes mirror to the platform audit log.

## 13. Environment variables

No new required variables. Optional: the existing AI provider settings (`AI_PROVIDER`, `AI_API_KEY`) enable AI explanations/summaries; without them the deterministic engine works unchanged. Existing `DATABASE_URL`, `AUTH_SECRET` unchanged.

## 14. Seed

`npx tsx prisma/seed-learning.ts` — idempotent: 11 skills (Forex Fundamentals → Strategy Development), 8 achievements, 7 XP rules. Creates only missing rows; never fabricates student progress.

## 15. Testing report (actual runs)

- `tests/unit/learning.test.ts` (14): streak day keys across timezones; month/year rollover; consecutive/missing days; multiple activities per day; streak-survival window; Tokyo midnight boundary; US DST spring-forward; duplicate/late-arriving absorption; empty input; mastery-criteria parsing + bounds; achievement-criteria validation (unknown metric, invalid thresholds); XP idempotency-key shape.
- `tests/unit/learning-db.test.ts` (20, real DB): XP award/duplicate/true-concurrency; per-user uniqueness on shared sources; compensating reversal + double-reversal refusal + untouched original; student self-award and rule-edit denial; admin adjustment audit + idempotency; path enrollment dedupe + draft rejection; stage locking with explicit prerequisite; progress 0→50→100 from real enrollments; completion XP exactly once across recomputations; enrollment marked COMPLETED; admin item validation + student management denial; unpublished-path invisibility; full evidence ladder including repeat-evidence gate; no-evidence-no-mastery; instructor review audit/pinning/supersession; evidence dedupe; achievement single award + snapshot + invalid metric rejection; goal compute/complete-once/no-duplicate-XP; pause/resume + foreign-goal denial; recommendation evidence rules, dedupe, dismissal, ownership, CONTINUE_PATH targeting.
- `tests/e2e/learning.spec.ts` (4): hub with real stats, seeded skills, honest empty states (points/streaks/achievements), roadmap honesty; goal create→pause→resume via UI; admin console/XP rules/skills/progress rendering; unauthenticated redirect.
- Regression: full suite 433/433 (29 files); Phase 11 E2E re-verified in the same run.

## 16. Known limitations (honest)

- The `MODULE_COMPLETED` XP rule is configured but module granularity is not yet auto-detected as a hook (course-level completion XP is live); enabling it requires a module-completion service hook — documented, not faked.
- Skill ↔ content relations are keyword-based, not a structured mapping table; instructors can steer relevance through skill naming/categories.
- Recommendations currently cover four rule families; REVIEW_PREREQUISITE is defined but fires only in configurations where a prerequisite item lags later items.
- Analytics page uses inline bars (no chart library); richer visuals can come later without data changes.
- ACTIVITY items measure qualifying study time against an anchor course; free-form instructor-verified activity sign-off is future work.
- AI explanations require the Phase 08/09 provider configuration; everything deterministic works without it.
