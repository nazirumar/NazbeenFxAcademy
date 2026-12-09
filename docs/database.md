# Database

## Stack

- **PostgreSQL 14+** (required; the project is never configured to silently fall back to SQLite)
- **Prisma ORM 6** with the classic `prisma-client-js` generator
- Migrations are SQL files under `prisma/migrations/` — apply with `npm run db:migrate` (dev) or
  `npm run db:deploy` (CI/production)

## Phase 01A schema

| Model | Purpose | Notes |
| --- | --- | --- |
| `User` | Identity + authorization | unique lowercase-normalized `email`, `passwordHash` (bcrypt only, nullable for OAuth-only users later), `role` enum, `status` enum, timestamps |
| `Profile` | Display profile | 1:1 with User (`userId` unique), displayName, avatarUrl, bio, timezone, preferredLanguage, timestamps |
| `Account` | Auth.js OAuth link table | `@@unique([provider, providerAccountId])`, cascade delete |
| `Session` | Auth.js server sessions | kept for adapter compatibility/future providers (current sessions are JWT) |
| `VerificationToken` | Auth.js email tokens | ready for the email-verification phase |

Enums:

- `Role`: `STUDENT, MEMBER, MENTOR, INSTRUCTOR, MODERATOR, ADMIN, SUPER_ADMIN`
- `AccountStatus`: `ACTIVE, PENDING, SUSPENDED, BANNED`

Indexes: `User.role`, `User.status` (frequent admin filters), unique constraints on
`User.email`, `Profile.userId`, `Session.sessionToken`, `VerificationToken.[identifier, token]`.

## Migrations

```bash
npm run db:migrate    # dev: creates/applies migrations + regenerates client
npm run db:deploy     # CI/prod: applies committed migrations only
npx prisma migrate status
```

Migrations so far:

- `20261201022928_init` — Phase 01A foundation (User/Profile/Account/Session/VerificationToken)
- `20261201043721_phase03_student_workspace` — Phase 03 student workspace (see below)

- `20261201070516_phase04_course_engine` — courses, modules, lessons, attachments,
  prerequisites, instructor assignments, learning paths, quizzes, attempts/answers,
  certificates, content revisions (29 tables + enums). `CourseEnrollment.courseId` became a
  hard FK and `LessonProgress.lessonId` links to `Lesson` (both tables were empty before the
  engine, so backfilling was safe).

All migrations verified applied against PostgreSQL.

## Phase 03 schema (student workspace & user management)

| Model | Purpose | Notes |
| --- | --- | --- |
| `StudentActivity` | Learning activity feed | `activityType` enum, optional `metadata` JSON + `relatedEntityId`; index `[userId, createdAt desc]` |
| `StudySession` | Server-validated study time | `durationSeconds` clamped server-side (30–3600 s), `startedAt/endedAt`; daily total capped 8 h |
| `LearningGoal` | Education-focused goals | `targetMinutesPerDay` (5–480), optional `targetDate`, `status` enum; never trading targets |
| `Notification` | Real platform events | `type` enum (`WELCOME`, `SECURITY_ALERT`, `LEARNING_GOALS`, …), `readAt`, `actionUrl`; index `[userId, readAt]` for the unread counter |
| `UserPreference` | Per-user workspace settings | PK = `userId` (1:1), theme/timezone/language/daily goal + notification toggles |
| `CourseEnrollment` | Student ↔ course link | `courseId` references the **typed catalog slugs** (`src/config/academy-data.ts`) — the hard FK arrives with the course engine tables; `@@unique([userId, courseId])`; nothing creates enrollments in Phase 03 |
| `LessonProgress` | Lesson progress foundation | same contract: `lessonId` becomes a hard FK when lessons exist; `@@unique([userId, lessonId])` |
| `PasswordResetToken` | Password reset requests | stores **SHA-256 hash only** (`tokenHash` unique), single-use (`usedAt`), 30 min expiry |
| `EmailVerificationToken` | Verification & email change | same hashed-token contract, 24 h expiry; `purpose` = `verify` / `email_change`, `pendingEmail` for changes |
| `AuditLog` | Privileged-change trail | `actorId` intentionally has **no FK** so entries survive account deletion; actor/target emails snapshotted |

New enums: `ActivityType`, `NotificationType`, `GoalStatus` (ACTIVE/COMPLETED/ARCHIVED),
`EnrollmentStatus` (ACTIVE/PAUSED/COMPLETED/CANCELLED), `LessonProgressStatus` (STARTED/COMPLETED).

User additions: `sessionVersion Int @default(0)` (JWT revocation — see docs/auth.md) and
`Profile.country String?`. All user-owned tables cascade-delete with the user.

## Email normalization

Emails are normalized to lowercase **in application code** (Zod transform in
`src/modules/auth/schemas.ts`) before queries and inserts, so lookups are consistent without
depending on a case-insensitive collation.

## Seed (`prisma/seed.ts`)

Idempotent by construction (upserts). Guarantees:

1. **Never creates an admin.** Role promotion happens only through `scripts/create-admin.ts`.
2. **Never hardcodes a production password.** Demo credentials are dev-only, guarded by
   `SEED_DEMO_DATA="true"`, and printed only when actually used. Override with
   `SEED_DEMO_PASSWORD` in local development.
3. Without the flag the seed performs no writes at all and prints guidance instead.

```bash
SEED_DEMO_DATA=true npm run db:seed
```

## Creating the first admin

```bash
ADMIN_EMAIL="you@example.com" \
ADMIN_PASSWORD="a-strong-password-1" \
npm run admin:create
```

- Pass credentials as **environment variables**, never CLI flags (shell history).
- If the user exists it is promoted (never demoted from SUPER_ADMIN); otherwise it is created
  with an ACTIVE status and a bcrypt-hashed password.
- Refuses to run in production unless `ALLOW_PRODUCTION_ADMIN_CREATE="true"` is set explicitly.

## Billing tables (Phase 05 and later)

- `membership_plans` — price columns are integer minor units (kobo) and
  `interval` supports `MONTHLY`, `QUARTERLY`, `YEARLY` and `ONE_TIME`. The
  idempotent `prisma/seed-plans.ts` seeds `free`, `pro` (monthly) and
  `pro-yearly`.
- `payments` — `amountMinor` is the *expected charge after discounts*;
  `discountMinor` and `couponId` record how a coupon changed it. Verification
  compares the provider amount against this value.
- `coupons` / `coupon_redemptions` — coupon definitions plus one redemption
  row per fulfilled payment. `coupon_redemptions.paymentId` is unique, which
  makes recording idempotent across the return page and webhooks.
- `gift_memberships` — one row per purchased gift, unique on both `code` and
  `paymentId`. `status` moves `PENDING → PAID → REDEEMED | EXPIRED | REFUNDED`;
  subscription/entitlement rows are created only when the recipient redeems.

## Conventions for future phases

- Domain tables map explicitly (`@@map("courses")` etc.) and reference `User.id` with cascade
  deletes where ownership implies destruction.
- Every new table gets `createdAt/updatedAt`.
- Money is stored as integer minor units (cents) with the currency code — never floats.
- Migrations are reviewed before committing; no `db push` against shared environments.
