# Phase 15 — Production readiness report

Date: 2026-12-02 · **Release status: READY_WITH_LIMITATIONS**

No critical or high-severity unresolved security issues remain (see §2). The limitations in §10 are operational (real email/payments provider accounts, NDPA legal review, hosted restore drills) rather than code defects; each is explicitly listed with its owner-facing consequence.

## 1. Security assessment (evidence-based)

| Area | State | Evidence |
|---|---|---|
| Password hashing | bcrypt cost 12 | `src/lib/security/password.ts`; anti-enumeration dummy-hash timing control |
| Brute force | rate limits on login/register/reset + SecurityEvent records | `src/lib/rate-limit.ts`, auth actions; Phase 14 hooks |
| Sessions | JWT, HTTP-only, SameSite=Lax, Secure + `__Secure-` prefix in production, sessionVersion invalidation | `src/lib/auth.ts` (hardened this phase) |
| Webhooks | HMAC-SHA256 + timingSafeEqual + payloadHash idempotency | `src/modules/billing/paystack.ts`, migration unique index |
| XSS | sanitize-html allow-list on community content; no raw user HTML elsewhere | `src/modules/community/markdown.ts` |
| Headers | nosniff, DENY, referrer, permissions-policy, COOP, HSTS | `next.config.ts` |
| Authorization | server-side RBAC on every admin surface; two-person privilege grants; last-SUPER_ADMIN lockout | 465 tests incl. RBAC matrix suites |
| Correlation | `x-request-id` on every request (proxy), echoed in response, stored on privileged audit entries | `src/proxy.ts` (Phase 15) |
| Privacy | user data export endpoint (audited), journal deletion with ownership checks | `/api/me/export`, journal actions |
| Upload security | no upload feature exists (URL references only) — documented guidance for future work | audit §2 |

## 2. Critical / high issues and remediation status

1. **HIGH — migration chain not portable** (phase10 dropped a manually-created index; fresh databases failed): **FIXED** — index creation moved into the chain with `IF NOT EXISTS`; drop made idempotent; verified by applying all 18 migrations to a brand-new database.
2. **HIGH — no backups / no tested restore**: **FIXED** — scripts + executed verification (§6).
3. **MEDIUM — no CI**: **FIXED** — GitHub Actions pipeline (`.github/workflows/ci.yml`).
4. **MEDIUM — no request correlation**: **FIXED** — proxy assigns `x-request-id`; privileged audits persist it.
5. **MEDIUM — no user data export**: **FIXED** — `/api/me/export` (redacted, audited).
6. **LOW — implicit cookie Secure flag**: **FIXED** — explicit `secure` + `__Secure-` prefix in production.
7. **LOW — missing composite indexes on hot admin paths**: **FIXED** — `20261202120000_phase15_portable_indexes`.

## 3–5. Test coverage and results (actual runs)

- TypeScript: **0 errors** (`tsc --noEmit`).
- ESLint: **0 errors, 76 warnings** (pre-existing unused-variable warnings in UI files; no new warnings introduced by Phase 15 beyond the CI workflow file, which is not linted by Next lint).
- Unit/integration: **465/465 passed (32 files)**, including 6 new Phase 15 critical-workflow tests (quiz grading persistence, lesson completion → certificate issuance with snapshot + idempotency, verified-payment → entitlement activation with unverified-payment denial, AI journal conversation ownership isolation via `getOwnedConversation`, privacy export scoping, correlation-id storage).
- E2E: **30 passed, 12 skipped (gated suites requiring external provider accounts)**, including 15-suite regression (auth, courses, learning, journal, community, tutor, tools, live, instructors, billing flows, guards, admin operations, public) and **4 new accessibility assertions** (lang/headings/labels/focus/images/button names — WCAG 2.2 AA subset).
- Production build: **exit 0** (`NODE_OPTIONS` heap cap needed once due to sandbox OOM during page collection — documented as a build-host requirement, not a code defect).

## 6. Backup verification and restoration test (executed)

- Backup: 125 tables → JSONL + manifest (SHA256 per table), `scripts/backup-db.mjs`.
- Restore: fresh `restore_probe` database; schema rebuilt from the migration chain; data loaded in FK-topological order (`scripts/verify-restore.mjs`).
- **Result: exit 0 — every table matched the manifest.** Three real defects were found and fixed by this drill (checksum trailing-newline mismatch, FK edge schema prefix, non-topological ordering) — the drill is what made the backup path trustworthy.
- `restore_probe` was dropped afterwards; production data untouched.

## 7. Performance findings

Documented in docs/phase-15-performance.md: bounded query budgets on all new admin/analytics paths, paginated lists (25/page), Phase 15 composite indexes, no chart/heavy client dependency added, no shared caching of private or billing state. Build bundle profile recorded.

## 8. Monitoring

- Public liveness: `/api/health` (status booleans only).
- Admin readiness: `/admin/system/health` (five-state model, no secrets).
- Structured logs with redaction; `x-request-id` correlation; SecurityEvent ledger; audit trail; webhook event monitor (Phase 14).

## 9. CI/CD

GitHub Actions: lockfile install → tsc → lint → migrations on an isolated Postgres 17 service → unit tests → `npm audit --audit-level=high` → production build; separate E2E job. No secrets in logs (CI uses fake values); production deploy is NOT automated.

## 10. Known limitations

1. **Email** — no provider account configured in this environment; transport truthfully reports NOT_CONFIGURED. Configure `RESEND_API_KEY` at deployment.
2. **Payments** — sandbox/provider keys not present here; billing E2E is gated. Deploy with Paystack keys and run the webhook smoke test (checklist §8 in production-deployment.md).
3. **NDPA legal review** — required before launch; engineering provides technical enablers only (docs/data-protection.md).
4. **Backups** — strategy + one executed verification exist; recurring scheduled backups and off-site storage require deployment infrastructure (commands provided).
5. **Session revocation** — JWT architecture; compromise response = status change + secret rotation.
6. **Accessibility** — targeted AA-subset assertions pass; a full audit with assistive-tech user testing remains open.
7. **File uploads** — feature absent by design; security guidance documented for when it is built.
