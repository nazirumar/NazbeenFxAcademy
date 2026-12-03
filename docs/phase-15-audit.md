# Phase 15 — Security, QA & Production-Readiness audit

Date: 2026-12-02 · Method: every claim verified against the actual code; environment confirmed healthy (node_modules, PostgreSQL 17, `.env`).

## 1. Existing security controls (verified)

- **Password hashing**: bcrypt cost 12 (`src/lib/security/password.ts`), uniform rejection on login (missing user / wrong password / non-active status indistinguishable), dummy-hash comparison to prevent user-enumeration timing.
- **Brute force**: `rateLimit` on register, login (10/5min), forgot-password, email actions (`src/lib/rate-limit.ts`); failures recorded as `SecurityEvent` (Phase 14).
- **Sessions**: Auth.js v5 JWT strategy, HTTP-only cookies, 30-day remember window, `sessionVersion` bump on password change invalidates old JWTs. Limitation: no server-side session store ⇒ revocation = status change / secret rotation (documented in admin-security.md).
- **Webhooks**: Paystack HMAC-SHA256 with `timingSafeEqual`; `payloadHash` unique constraint = idempotency; amounts always from server-side plan records; no card data stored anywhere.
- **Authorization**: `requireMinimumRole`/`hasPermission` re-verified on every admin route/service; permission catalog (24 keys) with SUPER_ADMIN implicit pass; two-person approval for privilege grants (Phase 14); last-SUPER_ADMIN lockout.
- **XSS**: community user content is Markdown → rendered → **sanitize-html** allow-list at write time; no raw user HTML anywhere else.
- **Headers**: `next.config.ts` sets nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy, COOP, HSTS; `poweredByHeader: false`.
- **Env**: Zod-validated `src/lib/env.ts` (27 schema entries); `.env.example` present; secrets never rendered (platform-settings shows presence flags only).
- **AI security**: retrieval restricted to PUBLISHED courses + ACTIVE/COMPLETED enrollments (verified in `src/modules/tutor/knowledge.ts`); journal isolation by `userId` scoping; daily request limits.
- **Logging**: structured logger with a redaction pass (`src/lib/logger.ts`).
- **Auditing**: append-only audit log + SecurityEvent ledger + export download auditing (Phases 14).

## 2. Missing controls / gaps (prioritized)

| # | Gap | Severity | Action this phase |
|---|---|---|---|
| 1 | No CI/CD pipeline | HIGH | GitHub Actions workflow (install→tsc→lint→unit→build) |
| 2 | No backups, no tested restoration | HIGH | `scripts/backup-db.sh` + `scripts/verify-restore.sh` + **real restore test against isolated DB** + docs |
| 3 | No request correlation IDs | MEDIUM | `x-request-id` generation in middleware + logger correlation + audit `correlationId` |
| 4 | No user-level data export (privacy) | MEDIUM | `/api/me/export` (JSON, redacted) + NDPA documentation |
| 5 | Missing indexes on hot Phase 14 paths (audit action+outcome, exportJob status, approvals status) | MEDIUM | additive migration |
| 6 | Accessibility not systematically verified | MEDIUM | targeted a11y E2E assertions + fixes |
| 7 | Performance unmeasured | LOW | build-output bundle analysis + query-budget documentation |
| 8 | Cookie `Secure` flag relies on NODE_ENV default | LOW | explicit cookie config with secure: production |

Non-issues verified: no file-upload feature exists (thumbnails are URL references; upload-security guidance documented for future work); external fetch is only the economic calendar against a fixed base URL with encoded params (no SSRF surface); no real-email/no-real-payment test paths exist (billing E2E uses `PAYSTACK_SECRET_KEY`-absent no-op mode).

## 3. Test coverage today

30 unit/integration files, 459 tests (auth security, RBAC matrix, billing lifecycle, journal, XP, mentorship, admin ops incl. 11 Phase 14 real-DB tests). 15 E2E specs covering auth flows, course flows, learning, journal, community, tutor, tools, live, instructors, billing, guards, admin operations, public pages.

**Untested critical workflows** (this phase): certificate issuance, quiz grading persistence, entitlement activation after verified payment, AI conversation ownership isolation, user data export/deletion, restore verification.

## 4. Performance concerns

- Admin overview uses a bounded query budget (verified, ~26 queries, paginated take limits) — acceptable.
- Course catalog/dashboard rely on indexes added in Phase 09; Phase 14 tables lack some composite indexes (fix above).
- Bundle size measured from production build output this phase; no heavy client components were added in Phases 13–14 (charts are server-rendered SVG).

## 5. Database risks

- 133 models; relations verified through Phases 03–14 migrations; `prisma migrate diff` used every phase (no destructive migration).
- Risk: long-running analytic queries (overview/quality) on large datasets — documented pagination/take limits mitigate; indexes improve.
- Migration safety procedure documented in database-reliability.md (diff → review → deploy on staging copy → backup first).

## 6. Deployment risks

- No documented deployment procedure, no health-check contract for orchestrators (`/api/health` exists: status booleans only).
- `SESSION_SECRET`/`AUTH_SECRET` rotation procedure undocumented (sessionVersion invalidation documented in admin-security.md).
- Single-node PostgreSQL assumed; connection pool defaults acceptable for current scale.

## 7. Backup and recovery gaps

None exist today: no `pg_dump` procedure, no retention, no off-site guidance, no restore verification. This phase delivers scripts, docs, and **one executed restore test** (row-count + integrity verification against an isolated database) — RPO 24h / RTO 4–8h stated as **targets, not guarantees**.

## 8. Implementation plan (execution order)

1. Security hardening: explicit cookie `secure` config; correlation-ID middleware; logger correlation; (verify-only: hashing, webhook, sanitization, retrieval, headers — no churn).
2. New integration tests: certificate issuance, quiz grading, entitlement activation, AI conversation ownership, privacy export, correlation redaction.
3. Index migration (additive).
4. Backup/restore scripts + executed restore test + backup-strategy.md + disaster-recovery.md.
5. Privacy: `/api/me/export` + data-protection doc (NDPA review areas flagged for qualified legal review).
6. CI workflow; production-deployment.md; environment-configuration.md.
7. Accessibility E2E assertions + reasonable fixes.
8. Performance documentation (build output + query budgets).
9. Full battery; phase-15-production-readiness.md with release status.

## 9. Explicit non-goals

No Docker requirement, no new frameworks, no APM vendor integration, no payment credential use in tests, no production deployment (requires explicit authorization), no legal-compliance claims (qualified legal review required).
