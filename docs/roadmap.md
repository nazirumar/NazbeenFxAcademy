# Roadmap

Phases are cumulative. Each phase ships working, verifiable increments — no feature is announced
before it exists. **Phases 01A–08 are complete; everything below is pending approval.**

> Note: the master prompt for "Phase 03" defined this phase as **Authentication, Student
> Workspace & User Management**. The course engine — originally listed as Phase 03 here — moved
> to Phase 04; later phases shifted accordingly.

## Phase 01A — Foundation & architecture (DONE)

Next.js 16 + TypeScript strict + Tailwind 4 + shadcn/ui foundation; PostgreSQL/Prisma schema and
migration; Auth.js v5 credentials auth with JWT sessions; RBAC (7 roles, explicit permissions,
server-side guards); student dashboard shell; admin shell; env validation; security headers; rate
limiting; logging; Vitest + Playwright; documentation.

## Phase 02 — Premium public website & brand experience (DONE)

Full public site on the existing foundation: rebuilt homepage (12 sections incl. five-step
framework, risk-first education, free learning, final CTA); `/academy` catalog with search,
category/difficulty/access filters and sorting; `/academy/[slug]` course detail pages (planned
curriculum, outcomes, prerequisites, FAQs, honest enrollment state); `/resources` + `/resources/[slug]`
educational article library; `/tools` with honest availability states; `/pricing` rebuilt to
Free/Pro/Mentorship with comparison (paid prices deliberately TBA); `/about` expansion; `/contact`
with validated server-action form (honeypot + rate limiting + honest no-email fallback); `/faq`
categorized with accessible accordion + FAQPage structured data; `/terms`, `/privacy`,
`/risk-disclosure` starter legal pages (marked for professional review); premium navbar with
scroll transition, active states and accessible mobile menu; rebuilt footer; SEO (per-page
metadata + canonical, Open Graph, sitemap, robots, Organization/WebSite JSON-LD); reduced-motion
support; `/courses` → `/academy` permanent redirect. Test suites extended (89 unit, 56 E2E).

## Phase 03 — Authentication, student workspace & user management (DONE)

- Completed flows: registration (confirm password, anti-enumeration), login with **remember me**
  (30 d vs 12 h via `sessionExpiresAt` claim), logout, forgot/reset password (hashed single-use
  tokens, generic responses, session invalidation), email verification + resend, email change,
  password change, account deletion (re-auth + typed confirmation)
- RBAC additions: `isAdmin`, `canManageUser`, last-SUPER-ADMIN lockout; audited admin student
  management (`/admin/students`, detail page, suspend/reactivate; role changes SUPER_ADMIN-only)
- Student workspace goes live: real overview widgets (enrollment/lesson/study/goal stats from
  the student's own rows), weekly study chart, activity timeline, learning goals CRUD,
  notification center + dropdown, editable profile, full settings (account, appearance,
  learning, notifications, security, deletion)
- `/api/me/**` REST surface with uniform envelope, Zod validation and strict user scoping
- Study-time tracking with server-side anti-inflation (clamped chunks, 8 h/day cap, rate limits)
- New models: StudentActivity, StudySession, LearningGoal, Notification, UserPreference,
  CourseEnrollment, LessonProgress, PasswordResetToken, EmailVerificationToken, AuditLog
  (migration `20261201043721_phase03_student_workspace`)
- Tests: 110 unit + extended E2E suites (auth flows, workspace, guards, public)

## Phase 04 — Course management & learning engine (DONE)

- DB-backed courses (status lifecycle DRAFT→IN_REVIEW→PUBLISHED→ARCHIVED with publish
  validation + ContentRevision snapshots), categories, learning paths
- Curriculum builder: modules, lessons (7 types), prerequisites, accessible reordering,
  per-lesson assessments; instructor ownership enforced on every mutation
- Lesson player `/learn/[courseSlug]/[lessonSlug]`: sanitized article content, media
  references via the safe media resolver, attachments behind access-checked routes,
  resume positions, prerequisite locks, prev/next, mobile curriculum nav
- Enrollment (free courses; premium honestly reports PAYMENT_REQUIRED), progress
  recomputed transactionally from real records
- Quiz engine: five question types, server-side grading in transactions, time/attempt
  limits, answer-key protection, attempt history, instructor grading queue for written
  answers
- Certificates: issued only on real completion (required lessons + required quizzes),
  public `/verify/[verificationId]` with revocation, printable layout
- Instructor workspace `/instructor` (assigned courses, students, assessments)
- Public `/academy` catalog + course pages now render from the database
- Tests: 124 unit + course-flow E2E (authoring → enrollment → learning loop → grading →
  certificate)

## Phase 05 — Billing & members (DONE)

- Configurable MembershipPlan system (kobo integer amounts, promo windows, intervals
  MONTHLY/QUARTERLY/YEARLY/ONE_TIME, activate/deactivate, provider plan sync)
- /pricing from real DB plans — no invented prices (Pro ships "Price to be announced")
- Paystack integration behind a provider abstraction: initialize/verify/refund/plan/
  subscription-disable, official HMAC-SHA512 raw-body webhook verification (timing-safe),
  documented event names, verify-before-value on charge.success, event persistence +
  payloadHash idempotency + admin retry
- Checkout flow with server-side amount/currency/owner validation; success redirects never
  grant access; failed payments never grant access
- Entitlement engine wired into the course-access service (premium courses unlock on verified
  membership); only implemented features are grantable
- Student billing: /dashboard/billing{,/history,/subscription} with paid-through cancellation
- Admin billing: memberships, plans, payments+detail (reconcile, refund), subscriptions,
  webhooks, refunds, revenue (pending never counted as collected)
- Tests: 140 unit (16 billing) + billing E2E flows; no live transactions used

## Phase 05 — Billing & members

(shipped as Phase 05 — see above.)

## Phase 06 — Forex trading calculators & session tools (DONE)

- Pure, unit-tested engines (`src/modules/tools/`): position size (quote→account
  conversion rates supplied by the user — never invented), pip/lot values
  (JPY, metals, CUSTOM specs; pip vs point vs tick), risk/reward with
  break-even win rate labeled pre-cost, DST-correct session clock (IANA
  timezones via Intl, no fixed offsets, local-date-anchored windows),
  Finnhub-backed economic calendar (server-side key, 60-min cache,
  stale-while-error, sanitized fields, honest not-configured state)
- Routes: /tools (live-tools section) + position-size, pip-calculator,
  risk-reward, forex-sessions, economic-calendar
- SavedCalculatorPreset with strict ownership (404 on foreign ids, 401
  anonymous, rate-limited mutations, schema-validated settings)
- Tests: 60 new unit tests (200 total) + 14 tools E2E tests
- Docs: docs/tools.md

- Market Lab: historical data ingestion + bar-by-bar replay (data licensing first)
- Market Replay: session-level practice execution
- Trading journal: structured entries, compliance tracking, process statistics
- Risk calculator (free tier, first tool to ship)

## Phase 07 — Trading journal & performance analytics (DONE)

- Models: TradingAccount, TradingStrategy, TradingSetup, JournalTrade,
  TradeScreenshot, TradingMistake(+Log), TradingRule, TradeReview,
  JournalPreferences (money = BigInt minor units; prices = Decimal(18,8))
- Engines: decimal.js trade calculations, 17-metric analytics with max
  drawdown, timezone-correct calendar grouping, discipline/review reports,
  injection-safe CSV export + validated template import
- 10 journal routes; analytics & CSV tools gated by JOURNAL_ANALYTICS (Pro)
- Attachment storage adapter (magic-byte validated, ownership-checked route)
- Tests: 66 unit (266 total) + 11 E2E (71 desktop total); docs/journal.md

## Phase 08 — AI journal assistant (DONE)

- Provider-independent AI abstraction (openai/groq/local, timeout+retry,
  normalized errors, usage tracking); truthful not-configured state
- Versioned safety system prompt (2026-12-v1) with injection fencing
- Journal context service over Phase 07 engines (data minimization)
- Deterministic insights with transparent evidence-strength labels
- AI weekly/monthly/custom reviews (facts vs interpretation, fail-closed)
- Discipline coach, strategy comparison, improvement plans (goals)
- Chat with conversations, feedback, usage limits (env-configurable)
- 8 routes; AI_TUTOR_ACCESS entitlement enforced server-side (Pro)
- Models: AIJournalConversation/Message/Insight/Review/Goal/Feedback/AIUsageRecord
- Tests: 17 unit (283 total) + 15 E2E (86 desktop) incl. mock-provider pass
- Docs: docs/ai-journal.md

## Phase 09 — AI Forex tutor & personalized learning assistant (shipped)

- Course-aware AI Forex tutor with versioned educational system prompt
  (no signals, no predictions, no profit promises — ever)
- Curriculum-grounded RAG: admin-approved knowledge sources, 3-layer access
  filtering, PostgreSQL FTS + pg_trgm retrieval (no pgvector required),
  source citations on every grounded answer
- Knowledge-base administration (/admin/tutor) with approval workflow and
  PENDING/PROCESSING/READY/FAILED/ARCHIVED processing statuses
- Forex topic library (7 categories; SMC/ICT/CRT framed as interpretations)
- AI practice quizzes (server-side answer keys, deterministic objective
  grading, bounded AI-assisted descriptive grading), flashcards with
  documented Leitner scheduling, lesson summarization
- Personalized roadmap from real progress records (accept/dismiss/complete)
- Entitlement-gated via Phase 05 (topics stay free); usage monitoring
- Routes: /dashboard/tutor/* (10) + /admin/tutor/* (2)
- Models: TutorConversation/Message/Feedback/Preference, KnowledgeSource/
  Chunk/ProcessingJob, TutorTopic, TutorFlashcard, FlashcardProgress,
  TutorPracticeQuiz/Question/Attempt, TutorRecommendation, TutorUsageRecord
- Tests: 31 unit (prompt-safety + extraction + grading + Leitner) +
  7 real-DB RAG security + 11 E2E (incl. mock-provider grounded-chat pass)
- Docs: docs/tutor.md

## Phase 10 — Community, forums & student collaboration (shipped)

- Topic spaces (12 seeded idempotently; admin CRUD, reorder, archive,
  course-bound spaces with enrollment enforcement)
- Discussions with safe Markdown (marked → sanitize-html at write time),
  threaded replies capped at depth 4, Q&A accepted answers, tags
- Reactions (DB-unique per user+target), bookmarks, space/discussion follows
- PostgreSQL FTS search with access filters baked into the candidate set
- Community profiles with @username + privacy toggles (profile & activity)
- Notifications on the Phase 03 engine: replies, mentions, accepted answers,
  followed activity, moderation notices (pref + block aware)
- Reporting (8 reasons), moderator queue, remove/restore, pin/lock, warn,
  suspend, ban (admin) — every action audited (ModerationAction + audit log)
- Symmetric user blocking with consistent visibility/interaction rules
- Routes: /community/* (11) + /admin/community/* (6)
- Models: CommunitySpace, DiscussionThread/Post/Reaction/Bookmark/Follow/
  Mention, CommunityReport, ModerationAction, CommunityBlock,
  CommunitySettings (+Profile privacy fields, +UserPreference.notifyCommunity)
- Tests: 14 pure-function (XSS/sanitizer/mentions/tags/depth) +
  13 real-DB service/security tests + E2E student loop & admin moderation
- Docs: docs/phase-10-community.md

## Phase 11 — Live classes, webinars & session management (shipped)

- Full session lifecycle (DRAFT → PUBLISHED/SCHEDULED → LIVE → COMPLETED, + CANCELLED/POSTPONED) with a
  pure, unit-tested state machine; derived LIVE status from the time window (no cron dependency)
- Race-safe registration: atomic conditional increment for capacity, transactional waitlist promotion,
  registration deadlines, duplicate prevention, admin waitlist management
- Meeting provider abstraction (EXTERNAL_LINK implemented; API driver interface honestly disabled;
  EMBEDDED only for allowlisted providers); meeting URLs stored server-only and handed out exclusively
  through the access-checked join endpoint (never in page source)
- Attendance methods (manual instructor/admin, expiring check-in codes; provider import modeled),
  all audited; registration never implies attendance
- Permission-gated replays (session/course/members access levels) and secure session resources
  (type/size/magic-byte validated uploads, UUID storage keys, access-checked downloads)
- Idempotent reminder jobs (unique per session+user+kind), honest delivery records, sweep on page
  visits + CRON endpoint; reschedule/cancel flows refresh or skip jobs and notify registrants
- Calendar (month grid + agenda, no libraries), valid ICS export, feedback system, community-thread
  integration via Phase 10 service, PAID_MEMBERS gate via new LIVE_CLASSES_ACCESS entitlement
- Routes: /dashboard/live/* (8) + /instructor/live/* (7) + /admin/live/* (7) + /api/live/* (6)
- Models: LiveSession family (11 tables) + SESSION_* notification types + LIVE_CLASSES_ACCESS feature
- Tests: 23 pure (lifecycle/ICS/validators) + 29 real-DB (concurrency, waitlist, security, IDOR,
  reminders, uploads, feedback) + 5 E2E (create→publish→register→cancel, meeting-URL-in-source check)
- Docs: docs/phase-11-live-learning.md

## Phase 15 — Security hardening, QA automation & production readiness (shipped)

- Fixed a HIGH database defect: migration chain was not portable (phase10 depended on a manually
  applied Phase 09 index); fresh databases failed. Indexes now live in the chain; verified end-to-end
- Explicit cookie hardening (Secure + __Secure- prefix in production); request correlation ids via
  proxy (x-request-id on responses, persisted on privileged audit entries)
- Isolated test database (test@test/test) with full migration chain — DB suites now provable on
  disposable data; real pg-less backup + restore-verification scripts with SHA256 manifest
- EXECUTED restoration test: fresh restore_probe DB rebuilt from migrations, all 125 tables
  checksum-verified, exit 0
- 6 new critical-workflow integration tests (quiz grading persistence, certificate issuance +
  idempotency, payment→entitlement activation incl. unverified-payment denial, AI conversation
  ownership isolation, privacy export scoping, correlation ids)
- Privacy: /api/me/export (audited, requester-scoped JSON export) + data-protection doc with NDPA
  review areas flagged for qualified legal review
- CI: GitHub Actions pipeline (install→tsc→lint→migrations→tests→audit→build; E2E job)
- Docs: phase-15-audit, production-readiness (READY_WITH_LIMITATIONS), backup-strategy,
  disaster-recovery, database-reliability, production-deployment, environment-configuration,
  data-protection, performance findings
- Accessibility: WCAG 2.2 AA subset E2E assertions (4 passing)
- Battery: 465/465 unit+integration (32 files), 30 E2E passed / 12 gated skips, tsc 0 errors,
  build exit 0

## Phase 14 — Advanced admin control center & platform operations (shipped)

- Unified dashboard (`/admin/overview`): 7/30/90-day ranges, previous-period comparison where data
  supports it, financial block separating SUCCESS/PENDING/FAILED/REFUNDED/net-collected (pending
  never counted as revenue), SVG trend charts (no new dependency), pending approvals, warnings
- User & role administration: `/admin/users` (+detail w/ audited internal notes), `/admin/roles`
  permission matrix, two-person approval workflow for SUPER_ADMIN grants (self-approval denied+audited)
- Content governance: review queue over the existing CourseStatus lifecycle (claim → decide →
  publish/changes/reject, all audited), course quality monitor (structural checks, ≥10-enrollment
  sample gate, never modifies content)
- Financial operations: payments/subscriptions/webhook operations views — provider-verified truth,
  reference lookup + timelines, no manual status overrides (tested), payload-free webhook monitor
- Audit explorer: action/actor/outcome/date filters + outcome/reason columns; AuditLog extended
  (outcome, reason, correlationId); append-only preserved
- Security monitoring: SecurityEvent ledger + auth-flow hooks (login failures, resets, verifications,
  role alerts), review/escalate workflow, honest "not an IDS" framing
- Notification admin: history + announcements (audience estimate, confirmation, 10-min rate limit,
  honest email-state); settings (6 DB-backed safe settings) + feature flags (server-side evaluation,
  CONFIRM-to-enable, change history)
- Health: /admin/system/health five-state model with real probes + /api/health liveness (unchanged)
- Reports: 8 CSV/JSON exports, column whitelists, email redaction, CSV formula-injection protection,
  ExportJob history, audited generation + downloads via /api/admin/exports/[id]
- 11 new permissions; 6 new tables + AuditLog extension (additive migration)
- Tests: 11 real-DB (authorization matrix, self-approval, lifecycle, redaction, injection, secrets,
  rate limit, webhook idempotency) + 2 E2E; full suite 459/459; build exit 0
- Docs: docs/phase-14-implementation.md, admin-permissions.md, admin-operations.md,
  admin-security.md, admin-health-monitoring.md

## Phase 13 — Instructor & mentor management (shipped)

- Instructor applications with audited admin review (self-approval denied + audited), approval
  provisioning role + draft profile; admin-only verification badge (never inferred from applications)
- Course/lesson assignments on the extended Phase 04 CourseInstructor table: LEAD/SUPPORTING roles,
  10-key scoped permission matrix (server-enforced), suspend/end/reactivate, full assignment history
- Instructor workspace: dashboard, privacy-walled assigned-student views (journals/AI/billing
  structurally excluded), assessment review via Phase 04 grading, Phase 10 community questions
- Mentorship: programs (6 types, 8 statuses), applications, TRANSACTIONAL capacity enrollment
  (FOR UPDATE row lock — concurrent-accept race tested to exactly 1), mentor workspace with
  explicit-visibility notes (MENTOR_PRIVATE/STUDENT_VISIBLE/ADMIN_VISIBLE, server-enforced),
  educational assignments linking Phase 12 goals
- Availability rules + date exceptions + appointments (UTC + IANA zones, DST-safe slot computation,
  transactional overlap prevention, 12h cancellation cutoff, optional Phase 11 LiveSession link)
- Moderated student feedback (one per experience, anonymous), teaching analytics (actions vs
  outcomes; no trading metrics), compensation agreement foundations (financial-admin only,
  verified-payment records, negative refunds, NO payout execution)
- Routes: /admin/instructors/* (6) + /admin/mentorship/* (5) + /dashboard/instructors/* +
  /dashboard/mentorship/* + /dashboard/teaching/apply + /instructor/* additions
- Models: 15 new tables + CourseInstructor extension; 3 new RBAC permissions
- Tests: 15 real-DB (capacity race, self-approval, notes visibility, overlap, IDOR, privacy) + 4 E2E;
  full suite 448/448
- Docs: docs/phase-13-instructor-mentor-management.md

## Phase 12 — Personalized learning, progress & gamification (shipped)

- Learning path engine over the Phase 04 LearningPath: stages, items (course/lesson/quiz/activity),
  strict prerequisites, publish/archive with revision counters, data migration of legacy course lists
- Progress computed from source records (CourseEnrollment, LessonProgress, passed QuizAttempt,
  server-clamped StudySession time) — no per-item caches that can drift or be destroyed by edits
- Evidence-based 11-skill mastery ladder with instructor reviews (audited) + SkillAssessment evidence
- Append-only XP ledger (unique idempotency keys, compensating reversals, audited admin adjustments),
  configurable reward rules; learning-only rewards by construction (no risk/volume/deposit events)
- Achievements with declarative criteria (metric + threshold), unique awards, provenance snapshots
- Deterministic timezone/DST-safe streaks from real qualifying events; typed learning goals extending
  the Phase 03 model; honest learning analytics; evidence-based recommendations with optional AI
  explanations via the existing provider adapter
- Routes: /dashboard/learning/* (9) + /admin/learning/* (9) + adjust-xp API
- Models: 12 new tables + LearningPath/LearningGoal extensions
- Tests: 14 pure (streak DST/timezones, criteria parsing) + 20 real-DB (XP concurrency/reversal,
  path locking, evidence ladder, security) + 4 E2E; full suite 433/433
- Docs: docs/phase-12-learning-progress.md

## Phase 08 — Hardening & scale

- **Shipped:** nonce-based strict CSP for scripts (`'strict-dynamic'`, no `unsafe-inline`) built
  per request in `src/proxy.ts` / `src/lib/csp.ts`; inline style attributes remain allowed because
  React style attributes cannot carry a nonce.
- **Shipped:** distributed rate limiting — shared Postgres counters with an optional Upstash Redis
  driver (`src/lib/rate-limit.ts`, `rate_limit_buckets`).
- **Shipped:** abuse monitoring and alerting — refused requests are deduplicated into
  `RATE_LIMIT_HIT` security events and forwarded to the owner Telegram chat, throttled per
  policy+subject with a global budget (`src/lib/abuse-monitor.ts`).
- **Shipped:** retention policy via the daily `retention` cron job (reviewed security events older
  than 180 days, expired limiter counters); backups and the monthly verified-restore runbook are in
  `docs/backup-strategy.md`.
- Remaining: legal copy review completion, load testing, cache components for public pages,
  observability dashboards.

## Operational additions (shipped after Phase 08)

- **Telegram owner bot** — contact-form alerts plus read-only `/status`, `/stats`, `/messages`,
  `/activity` in one configured chat. Signed webhook (`X-Telegram-Bot-Api-Secret-Token`,
  constant-time compare), single-chat allowlist, per-chat command rate limit, audited test sends;
  reports Telegram's own delivery errors instead of faking success. Setup: `docs/setup.md` §7d.

## Standing principles

1. Education, never financial advice; no profit promises anywhere in the product.
2. No feature appears in the UI before it works server-side.
3. Every phase ships tests + documentation updates.
