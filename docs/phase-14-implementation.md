# Phase 14 — Advanced Admin Control Center & Platform Operations

Status: **implemented and tested** (459/459 unit tests across 31 files incl. 11 new real-DB tests, E2E green, TSC clean, lint clean, production build exit 0).

## 1. Prior state (from docs/phase-14-audit.md, verified)

The admin area already had 58 pages: admin shell (server-side ADMIN guard), users/students management with last-SUPER_ADMIN protection, payments/subscriptions/memberships/revenue/refunds/webhooks (Phase 05), community moderation (Phase 10), instructors/mentorship (Phase 13), courses/lessons/learning-paths/live/learning, platform-settings (read-only), audit-logs. Recharts was absent — charts are small server-rendered SVG components (no new dependency).

## 2. Newly implemented

**Modules A–L** on top of the existing systems:
- A: `/admin/overview` — date ranges (7/30/90d) with previous-period comparison, user/course/team/community sections, a financial block separating SUCCESS / PENDING (never revenue) / FAILED / REFUNDED / net collected / subscription value, SVG trend charts, pending approvals, operational warnings, recent admin activity, quick links. `src/modules/admin/metrics.ts` (bounded query budget, real records only).
- B: `/admin/users` + `/admin/users/[id]` (reuses Phase 03 `listStudents`/`getStudentDetail`/status+role forms; adds role filter + audited internal admin notes via `AuditLog`), `/admin/roles` (permission matrix, approval-request workflow). SUPER_ADMIN grants now go through `AdminApprovalRequest` (requester ≠ approver; audited; executes on approval).
- C: `/admin/content` + `/admin/content/review` (claim → preview → approve/request-changes/reject over the EXISTING `CourseStatus` lifecycle; `ContentReview` records; audited; author notified) + `/admin/courses/quality` (structural checks only; completion signals gated at ≥10 enrollments; never modifies content).
- D: `/admin/payments/operations` (reference lookup → detail/timeline/related webhooks; status+currency filters), `/admin/subscriptions/operations` (status counts + MRR-value aggregate labelled as plan amounts, not recognized revenue), `/admin/webhooks/operations` (event monitor without payloads). **No manual payment status override exists anywhere** — tested.
- E: Phase 13 consoles reused as-is (no duplicate models); cross-linked from the overview.
- F: Phase 10 moderation queue reused; linked from content governance.
- G: `/admin/audit-logs` extended: action/actor/outcome/date filters, outcome+reason column, pagination. `AuditLog` gained `outcome`, `reason`, `correlationId` (additive migration). Logs remain append-only — no update/delete surface exists.
- H: `/admin/security` — `SecurityEvent` ledger with kinds (LOGIN_FAILURE, PASSWORD_RESET_COMPLETED, EMAIL_VERIFIED, ROLE_CHANGE_ALERT, RATE_LIMIT_HIT, …), severity, review/notes/escalate; hooks added in the credentials `authorize` (failures, non-active attempts) and reset/verify flows. Honest note: not an IDS.
- I: `/admin/notifications` — history with recipient/type/read state + admin announcements: audience estimate from real data, mandatory confirmation, 10-minute rate limit, audit, and **honest** email state (in-app is the only guaranteed channel; when `RESEND_API_KEY` is unset the UI says email is not sent).
- J: `/admin/settings` (6 DB-backed safe settings, bool/IANA-timezone validation, typed CONFIRM for critical ones; secrets never editable here) + `/admin/feature-flags` (enable/disable with role targeting, CONFIRM required to enable, change history, server-side evaluation via `isFlagEnabled`).
- K: `/admin/system/health` — five-state model (HEALTHY/DEGRADED/UNAVAILABLE/NOT_CONFIGURED/UNKNOWN): DB probed with latency; email/Paystack/AI/storage by configuration presence; jobs honestly NOT_CONFIGURED (inline webhook processing); 24h audited-failure count; no secrets/hostnames/raw errors.
- L: `/admin/reports` — 8 report kinds (users/enrollments/payments/refunds/subscriptions/mentorship/audit/moderation), CSV+JSON, column whitelists, email redaction (`ab***@t***`), CSV formula-injection neutralization, `ExportJob` history, audited generation + permission-rechecked audited download via `/api/admin/exports/[id]`. Audit exports require `audit:export` (SUPER_ADMIN).

## 3. Database changes (migration `20261202113000_phase14_admin_operations`)

New tables: `PlatformSetting`, `FeatureFlag`, `SecurityEvent`, `ContentReview`, `ExportJob`, `AdminApprovalRequest`. `AuditLog` extended with `outcome`/`reason`/`correlationId`. Additive only; no data touched. `NotificationTemplate` intentionally omitted (no template infrastructure exists).

## 4. Permissions added (colon convention, in `src/modules/auth/roles.ts`)

`users:suspend`, `content:review`, `payments:operations`, `refunds:manage`, `security:view`, `audit:export` (SUPER_ADMIN), `settings:manage` (SUPER_ADMIN), `flags:manage` (SUPER_ADMIN), `reports:export`, `notifications:admin`, `health:view` — all ADMIN+ unless noted; SUPER_ADMIN implicit everywhere.

## 5. Routes added

Pages: `/admin/overview`, `/admin/users{,/[id]}`, `/admin/roles`, `/admin/content{,/review}`, `/admin/courses/quality`, `/admin/payments/operations`, `/admin/subscriptions/operations`, `/admin/webhooks/operations`, `/admin/security`, `/admin/notifications`, `/admin/settings`, `/admin/feature-flags`, `/admin/system/health`, `/admin/reports`. API: `/api/admin/exports/[id]` (GET, permission-rechecked, audited). Nav wired in `src/config/navigation.ts`.

## 6. Files created / modified

Created: `src/modules/admin/{metrics,operations,observability,platform}.ts`, `src/components/admin/{admin-charts,admin-controls}.tsx`, 14 page files + export route, `tests/unit/admin-ops-db.test.ts`, `tests/e2e/admin-operations.spec.ts`, 5 docs. Modified: `prisma/schema.prisma`, `src/modules/auth/roles.ts`, `src/lib/audit.ts` (extended `writeAudit` with outcome/reason/correlation — return value added, callers unaffected), `src/lib/auth.ts` + `src/modules/auth/actions.ts` (security-event hooks), `src/modules/admin/queries.ts` (audit filters), `src/modules/admin/actions.ts` (Phase 14 actions appended; Phase 03 exports preserved), `src/app/admin/audit-logs/page.tsx`, `src/config/navigation.ts`, `docs/roadmap.md`.

## 7. Security model

Server-side re-verification on every route/action (`requireMinimumRole`/permission checks inside each service) · IDOR-safe by construction (all queries scoped by permission, never by client input) · self-approval and self-role-grant denied + audited · last-SUPER_ADMIN lockout preserved · two-person approval for SUPER_ADMIN grants · financial read-only truth · secrets redacted in health and exports · audit logs append-only · rate limit on announcements.

## 8. Test results (actual runs)

- `tests/unit/admin-ops-db.test.ts` — **11/11**: authorization boundaries (student/instructor/admin denials across every module), last-SUPER_ADMIN + no-mutator-surface, self-approval denial audited, second-admin grant executes + audited, content lifecycle (claim/changes-requested→DRAFT/approve→PUBLISHED, double-claim denial, comment requirement), notes audited, metrics (pending ≠ revenue), quality flags, security events (no secrets in output), settings/flags validation + server-side role targeting + CONFIRM gates, exports (permissions, redaction, formula injection, generation+download audit), health honesty (HEALTHY DB, no credentials in payload), announcement rate limit + honest email-skip, webhook payloadHash idempotency.
- Full unit suite **459/459** (31 files — Phases 03–14 suites all pass).
- E2E: `admin-operations.spec.ts` **2/2** (all 15 consoles render; unauthenticated redirect), instructors **4/4**, learning **2/2**, live green.
- `tsc --noEmit` 0 errors; ESLint 0 errors on all Phase 14 files; `next build` exit 0.

## 9. Known limitations

- No session revocation (Auth.js JWT strategy — signOut clears the cookie only); documented in admin-security.md.
- Announcements are in-app only unless Resend is configured; no per-user delivery tracking.
- No background job system — health reports NOT_CONFIGURED honestly.
- Flag targeting is role-level only (no per-user targeting by design).
- `/admin/community` and Phase 13 consoles are reused unchanged (they already cover Modules E/F).
- Overview comparisons require prior-period rows; they show "no comparable previous data" rather than fake percentages.
