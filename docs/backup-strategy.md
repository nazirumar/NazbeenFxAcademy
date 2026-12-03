# Backup strategy

## Targets (operational goals — NOT measured guarantees)

- **RPO target: ≤ 24 hours** (nightly full backup; increase frequency as data value grows).
- **RTO target: 4–8 hours** (restore + verify + redeploy).

## PostgreSQL backup

**Preferred (Linux server with postgres tools):**
```bash
# Nightly full logical backup with custom format (compressed, restorable via pg_restore)
pg_dump --format=custom --file=/var/backups/nazbeen/nazbeen-$(date +%F).dump "$DATABASE_URL"
# Weekly plain-SQL copy for long-term readability
pg_dump --format=plain --file=/var/backups/nazbeen/nazbeen-week-$(date +%V).sql "$DATABASE_URL"
```
**Portable fallback (any host with Node; used for this project's verification):**
```bash
node scripts/backup-db.mjs /var/backups/nazbeen/nightly     # JSONL + manifest with SHA256 checksums
```

## File storage backup

User content is referenced by URL in the database; object storage (S3-compatible) should be
versioned and replicated by the provider. For the local-driver fallback, back up
`.next/`-independent storage paths together with the database.

## Encryption & off-site storage

- Encrypt dumps at rest: `gpg --symmetric --output dump.dump.gpg dump.dump` (passphrase from the secret manager, never committed).
- Copy the encrypted artifact to a second location (object storage bucket in a different region or a separate host) before deleting the oldest local copy.
- Retention: keep 7 daily, 4 weekly, 3 monthly copies. Never place backups in a public directory.

## Verification (mandatory)

A backup is only considered valid after a **verified restore**:

```bash
node scripts/verify-restore.mjs <backup-directory> <isolated-database-url>
```

The script rebuilds the schema from the migration chain on the isolated target, loads the data
in FK-safe order, and compares per-table row counts and SHA256 checksums against the manifest.
It exits non-zero on any mismatch.

**Executed verification record (2026-12-02):** backup of the isolated test database (125 tables,
15 rows) restored into a fresh `restore_probe` database — all tables matched; exit code 0.
Re-run this procedure monthly and after any schema migration.

## Restoration procedure

1. Provision an isolated database (never restore over production in place).
2. Run `prisma migrate deploy` against it (schema from migrations — proven portable).
3. Run `scripts/verify-restore.mjs` and require exit 0.
4. Point a staging application instance at the restored database and smoke-test sign-in, enrollment, and payments read paths.
5. Only then promote: stop the app, repoint `DATABASE_URL`, restart, watch `/api/health`.
