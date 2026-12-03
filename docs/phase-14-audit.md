# Phase 14 — Repository audit & implementation plan

Date: 2026-12-02 · Auditor: Phase 14 implementation pass · Scope: Advanced Admin Control Center & Platform Operations

## 1. Method

Every claim below was verified against the actual code (files read, not inferred from the roadmap). The sandbox environment was confirmed healthy (node_modules, PostgreSQL 17, `.env` present) before the audit.

## 2. What already exists (verified — must be reused, never duplicated)

**Admin shell & navigation (Phase 03, extended through Phase 13)**
- `src/app/admin/layout.tsx`: server-side guard `requireMinimumRole("ADMIN")` re-verified per request; SidebarProvider shell + `AdminSidebar`/`AdminHeader` components.
- `src/config/navigation.ts` admin nav (21 entries). Sidebar is persistent; collapsible via the existing shadcn sidebar primitive.
- 58 admin `page.tsx` files across 21 sections.

**Module inventory vs Phase 14 plan**

| Phase 14 module | Existing state |
|---|---|
| A. Unified dashboard | `/admin` + `getPlatformStats`/`getRecentUsers` exist (Phase 03). **Missing:** date-range filtering, period comparison, financial status breakdown (SUCCESS/PENDING/FAILED/REFUNDED/net), pending-approval tasks, operational warnings, charts. → **extend**. |
| B. Users & roles | `/admin/students` + `/[id]` with search/status filters, `changeUserStatus` (already refuses to suspend/ban the last active SUPER_ADMIN), `changeUserRole` (requires `users:promote` = SUPER_ADMIN only). **Missing:** `/admin/users` alias route per spec (spec route names), registration-date filter, role filter (exists), internal admin notes, granular permission keys, two-person approval for SUPER_ADMIN grants. |
| C. Content governance | `CourseStatus` enum **already contains IN_REVIEW**; course admin CRUD exists. **Missing:** review queue UI, reviewer comments/approval/rejection records (`ContentReview` model), publication history, course quality monitor. Community content moderation already exists (Module F). |
| D. Financial operations | Phase 05 complete: `/admin/payments`(+`/[id]`) with status filter + search + pagination, `/admin/subscriptions`, `/admin/memberships`, `/admin/revenue`, `/admin/refunds` (PENDING→provider-confirmed flow with `providerRefundId`), `/admin/webhooks` monitor backed by `WebhookEvent` (payloadHash unique = idempotency, attempts, status, error). Payment writes go through the service with verified provider records; no browser-trusted amounts. → **extend with operations dashboards + tighter permission keys**, not rebuild. |
| E. Instructor/mentorship admin | Phase 13 complete (`/admin/instructors/*`, `/admin/mentorship/*` incl. agreements + appointments). → **integrate links/overviews only**. |
| F. Community moderation | Phase 10 complete: report queue, `resolveReport`, `performModerationAction` (REMOVE/RESTORE/PIN/WARN/SUSPEND/BAN…), moderation history, blocks. → **extend surfaced admin overview only**. |
| G. Audit explorer | `/admin/audit-logs` exists (paginated, action/target display). `AuditLog` model: actorId/actorEmail/action/targetType/targetId/targetEmail/metadata/createdAt. **Missing:** outcome/reason/correlationId columns (extend, additive), filters (actor/action/resource/date), safe detail view, export. |
| H. Security monitoring | **Missing entirely** (`SecurityEvent` model + `/admin/security`). Auth is Auth.js v5 **JWT strategy** — no DB sessions, so "session revocation" is not supported by the current architecture (documented limitation; signOut clears the cookie only). Login failure hooks exist in the credentials provider (`CredentialsSignin` path) where SecurityEvent rows can be written. Rate limiting exists (`src/lib/rate-limit.ts`, in-memory). |
| I. Notification admin | **Missing** (`/admin/notifications`). `Notification` model is in-app only (no delivery status column, no email delivery tracking). Email transport exists (`src/lib/email`) behind `RESEND_API_KEY`. → honest states: in-app = delivered; email = "not configured" when unset. Bulk announcement with confirmation + recipient estimate + rate limit + audit. |
| J. Settings & flags | `/admin/platform-settings` exists but is **read-only env presence flags**. **Missing:** editable DB-backed safe settings (`PlatformSetting`), feature flags (`FeatureFlag`). |
| K. Health | Public `/api/health` (DB probe only). **Missing:** admin `/admin/system/health` with 5-state model (HEALTHY/DEGRADED/UNAVAILABLE/NOT_CONFIGURED/UNKNOWN), timeouts, no secrets. |
| L. Reports & exports | **Missing entirely** (`ExportJob`, `/admin/reports`). |

**Reuse bases (verified surfaces)**
- RBAC: `PERMISSIONS` catalog (13 colon-convention keys), `hasPermission`/`hasMinimumRole`/`isAdmin`; `requireAuthenticatedUser`/`requireMinimumRole` in `src/lib/authorization.ts`.
- Admin services: `src/modules/admin/{service,queries,actions}.ts`; billing `src/modules/billing/*` (Paystack, entitlements, money, webhooks); community `src/modules/community/moderation.ts`; instructors/mentorship Phase 13 modules; audit `src/lib/audit.ts` (`writeAudit`).
- `zod`, in-memory rate limiter, `sonner`, shadcn/ui, existing table/badge/pagination patterns.
- **Recharts: ABSENT** from package.json. The spec permits charts "only where meaningful" — charts will be small server-rendered SVG components (no new dependency), keeping the stack Windows-lightweight.

## 3. Architectural inconsistencies / security notes relevant to Phase 14

1. `AuditLog.metadata` is free-form JSON — fine, but events lack explicit outcome/reason/correlationId; extend additively (nullable columns + migration), never replace.
2. JWT sessions mean admin "revoke sessions" is not implementable without an architecture change → out of scope; document honestly.
3. `changeUserRole` is SUPER_ADMIN-only and already blocks last-SUPER_ADMIN demotion (service refuses when count would hit zero) — verified message "The last active Super Admin account cannot be suspended or banned."
4. `/admin/platform-settings` shows only presence flags — no secrets leak (verified).
5. Payment admin pages never write amounts; webhooks are signature-verified + idempotent via `payloadHash`.
6. Community moderation renders sanitized content only (existing pipeline renders stored sanitized HTML produced at write time).
7. No N+1 audit on the new overview: use targeted `count`/`aggregate` queries with a small fixed query budget.

## 4. Implementation plan (execution order per Phase 14 prompt)

1. **Schema additions (additive migration):** `FeatureFlag`, `PlatformSetting`, `SecurityEvent`, `ContentReview`, `ExportJob`, `AdminApprovalRequest`; extend `AuditLog` with `outcome`, `reason`, `correlationId` (nullable). No destructive changes.
2. **Permissions (adapted to existing colon convention):** `users:suspend` (ADMIN+), `content:review` (ADMIN+), `payments:operations` (ADMIN+), `refunds:manage` (ADMIN+, gates the existing refunds page actions), `security:view` (ADMIN+), `audit:export` (SUPER_ADMIN), `settings:manage` (SUPER_ADMIN), `flags:manage` (SUPER_ADMIN), `reports:export` (ADMIN+), `notifications:admin` (ADMIN+), `health:view` (ADMIN+). `users:promote` stays SUPER_ADMIN-only for role changes; SUPER_ADMIN grants additionally go through `AdminApprovalRequest` (requester ≠ approver).
3. **Services** (logic outside UI): `src/modules/admin/` extensions — `metrics.ts` (dashboard ranges/comparisons/financial breakdown), `notes.ts` (admin notes via audited AuditLog entries), `approvals.ts`, `content-review.ts`, `course-quality.ts`, `security.ts`, `notifications-admin.ts`, `settings.ts`, `flags.ts`, `health.ts`, `exports.ts` (CSV/JSON + formula-injection guard + redaction + ExportJob lifecycle).
4. **Routes** (extend or create, per spec names):
   - Extend: `/admin` + `/admin/overview`, `/admin/users`(+`[id]`, aliasing the existing students service), `/admin/roles`, `/admin/content{,/review}`, `/admin/courses/quality`, `/admin/payments/operations`, `/admin/subscriptions/operations`, `/admin/webhooks/operations`, `/admin/community`, `/admin/audit-logs`, `/admin/notifications`, `/admin/platform-settings` → `/admin/settings`, `/admin/reports`.
   - New: `/admin/security`, `/admin/feature-flags`, `/admin/system/health`.
   - `/admin/instructors` + `/admin/mentorship` get cross-link overviews (no logic changes).
5. **Approval workflow:** `AdminApprovalRequest` for SUPER_ADMIN grants (+ config-critical flag/setting changes marked critical). Requester cannot approve own request; audited.
6. **Tests:** real-DB suite `tests/unit/admin-ops-db.test.ts` — authorization boundaries, last-SUPER_ADMIN protection, self-approval denial, unverified-payment marking refusal (service refuses non-verified states), webhook idempotency (existing behavior pinned), audit immutability (no update/delete surface), CSV formula-injection neutralization, export permission enforcement + redaction, health check secrecy, flag/setting audit. E2E: admin consoles render + unauthorized redirect.
7. **Docs:** `docs/phase-14-implementation.md`, `docs/admin-permissions.md`, `docs/admin-operations.md`, `docs/admin-security.md`, `docs/admin-health-monitoring.md`; roadmap update.

## 5. Explicit non-goals (this phase)

No payouts, no new payment engine, no duplicate moderation/community models, no session-revocation rework (JWT architecture), no heavy monitoring infrastructure, no `NotificationTemplate` (no template infra exists; documented), no Docker, no Recharts dependency (server-rendered SVG charts instead).
