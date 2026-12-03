# Database reliability

## Migration procedures

- The migration chain is the schema source of truth (`prisma/migrations/*`). Phase 15 fixed a
  portability defect: the phase10 migration referenced a Phase 09 index that had only been applied
  by `scripts/apply-phase09-indexes.ts` (never in the chain). Fresh databases failed. The index is
  now created by migration `20261202120000_phase15_portable_indexes` (`IF NOT EXISTS`), and the
  phase10 `DROP INDEX` is idempotent (`IF EXISTS`). Verified: the chain applies cleanly to a brand-new database.
- **Procedure for every schema change:** `prisma migrate diff` → review SQL by hand → `prisma migrate dev` locally → `prisma migrate deploy` on staging copy → backup → deploy production. Never edit an applied migration; add a new one.
- If a migration fails mid-apply: `prisma migrate resolve --rolled-back <name>` after fixing the cause, then re-deploy.

## Indexes

- Phase 09 performance indexes (FTS + trigram on `knowledge_chunks`) are now part of the chain.
- Phase 15 additions: `audit_logs(action, outcome)`, `audit_logs(outcome, createdAt desc)`,
  `export_jobs(status, createdAt desc)`, `security_events(userEmail, createdAt desc)` — supporting
  the audit explorer and security views with filters on large tables.
- Existing hot-path indexes from Phases 03–14 were reviewed; the critical access paths
  (users.email, payments.reference unique, webhook payloadHash unique, course slugs, enrollment
  lookups) are covered by unique constraints or explicit indexes in migrations.

## Data integrity rules

- Money is stored as integer minor units (`amountMinor`) — no floating point.
- Idempotency via unique constraints (`webhook_events.payloadHash`, `certificates.userId_courseId`,
  payment `reference` unique) rather than application checks alone.
- Multi-record state changes run in `db.$transaction` (quiz grading, content review decisions,
  enrollment completion).

## Maintenance

- Connection handling: single Prisma client (`src/lib/db.ts`); default pool sized for single-node deployment.
- Recommended (production): enable `pg_stat_statements`, monitor slow queries, `VACUUM ANALYZE` weekly during low traffic.
- All destructive SQL is prohibited in migrations; additive-only policy enforced since Phase 03.
