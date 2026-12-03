# Phase 03 implementation plan — Authentication, Student Workspace & User Management

Scope per the master prompt (this phase ≠ the roadmap's "course engine" phase; the roadmap is
renumbered in docs/roadmap.md after this phase ships).

## Audit findings (start state)

- Phase 01A foundation: Auth.js v5 credentials + JWT sessions, bcrypt(12), anti-enumeration dummy
  hash, 7-role RBAC with explicit permission allow-lists, server-side guards
  (`requireAuthenticatedUser/MinimumRole/Role/Permission`), rate limiting (in-memory), env
  validation, security headers, `proxy.ts` cookie-presence guard, honest empty states everywhere.
- Phase 02: full public website, typed course catalog in `src/config/academy-data.ts` (no DB
  course models — deliberate).
- Gaps this phase closes: no confirm-password/email-verification/password-reset flows, no
  remember-me, no session invalidation, no activity/goals/notifications/preferences/enrollment
  models, no `/api/me` API, dashboard/profile/settings read-only, admin students read-only, no
  audit log.

## Key design decisions

1. **Remember me** — Auth.js v5 fixes cookie+JWT expiry to `session.maxAge`; per-login duration is
   enforced with a `sessionExpiresAt` JWT claim (unchecked = 12 h, checked = 30 d) validated in the
   `jwt` callback. Real behavioral difference, no client-visible secrets.
2. **Session invalidation** — `User.sessionVersion` (int) embedded in the JWT at sign-in and
   re-checked against the DB in the `jwt` callback. Password change/reset bumps it; all existing
   JWTs die immediately.
3. **Registration** — keeps anti-enumeration (uniform redirect for new/duplicate emails). New
   users get an EmailVerificationToken; email "delivery" goes through the provider interface —
   no-op provider logs it; in non-production the UI dev-fallback shows the link honestly. Users
   can sign in unverified; sensitive actions (email change, account deletion) require a verified
   address.
4. **Tokens** — reset/verification tokens are 32-byte random, stored as SHA-256 hashes, single-use,
   expiring (reset 30 min, verification 24 h). Verification endpoints consume `usedAt`.
5. **Enrollment schema without enrollment** — `CourseEnrollment`/`LessonProgress` tables exist
   (string `courseId`/`lessonId` until the course engine adds real course tables + FKs). Nothing
   creates enrollments this phase, so every UI count is genuinely derived data (zeros with honest
   empty states). No self-enroll, no admin-enroll — no invented results.
6. **RBAC additions** — `isAdmin()`, `canManageUser(actor, target)`: actor rank must exceed target
   rank; role changes require `users:promote` (SUPER_ADMIN only); the last active SUPER_ADMIN
   cannot be demoted/suspended/banned; admins cannot act on themselves for role/status.
7. **Study-time anti-inflation** — client tracker only counts visible-tab seconds and posts chunks
   (≤ 3600 s) every 5 min; server clamps duration (min 30 s), rejects future/very old timestamps,
   caps at 8 h/day per user, rate-limits request frequency. Stats derive from clamped values.
8. **API envelope** — `{ ok: true, data }` / `{ ok: false, error: { code, message, fields? } }`;
   401/403/404/429 semantics; every record scoped by session user id.
9. **Sessions page** — JWT strategy has no enumerable server sessions: Settings/Security shows the
   current session (signed-in/expires) and offers "sign out everywhere" (sessionVersion bump +
   local sign-out). Documented limitation.

## Build order

schema → libs (tokens/authorization/activity/notifications/email templates) → auth server actions
→ /api/me routes → shared components → auth pages → dashboard pages (overview/learning/goals/
notifications/profile/settings + nav renames) → admin (students list/detail, audit logs) → tests →
docs → full verification (tsc, lint, vitest, Playwright E2E with DB, prod build, visual check).
