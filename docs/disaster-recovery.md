# Disaster recovery runbook

Recovery targets (goals, not guarantees): **RPO ≤ 24 h** (last verified backup), **RTO 4–8 h**.

## Scenario matrix

| Scenario | Impact | Response |
|---|---|---|
| Application crash / bad deploy | Downtime, no data loss | Redeploy previous build; rollback steps in docs/production-deployment.md |
| Database data corruption / bad migration | Data loss risk | Restore from last verified backup (procedure below) |
| Database host loss | Downtime + data loss | Restore on a new host; repoint `DATABASE_URL`; verify `/api/health` |
| Secret compromise | Account/session risk | Rotate `AUTH_SECRET` (invalidates all JWTs), rotate provider keys, audit security events |
| Provider outage (Paystack/AI/email) | Feature degradation | Platform stays up; `/admin/system/health` shows UNAVAILABLE/NOT_CONFIGURED states truthfully |

## Data restoration procedure (from a verified backup)

1. Freeze writes: stop the application process (or set a maintenance notice via `/admin/settings`).
2. Provision an isolated PostgreSQL instance and database.
3. `prisma migrate deploy` against the isolated instance (migrations are the schema source of truth).
4. Load the backup: `node scripts/verify-restore.mjs <backup-dir> <isolated-url>` — must exit 0.
5. Compare the newest records with expectation (e.g., latest known enrollment) to choose the best backup.
6. Promote the isolated instance: stop app → repoint `DATABASE_URL` → start → check `/api/health` and `/admin/system/health`.
7. Record the incident in the audit log (admin note + operational journal).

## Testing

- Monthly: run the backup + verify-restore cycle against an isolated database (documented in backup-strategy.md).
- Quarterly: full runbook walkthrough in staging, including secret rotation.
- These drills are the only accepted evidence of recoverability; unverified backups are treated as nonexistent.
