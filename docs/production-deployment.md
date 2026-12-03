# Production deployment guide

Target: a single Linux host (or PaaS) running Node 22 + PostgreSQL 17. Windows development works with `npm run dev`; production deployment assumes a Linux/Unix runtime. Docker is NOT required.

## 1. Environment configuration

Copy `.env.example` → `.env` and set every required variable (see docs/environment-configuration.md). In production:
- `AUTH_SECRET` — 32+ random bytes (`openssl rand -base64 32`); rotate on suspicion of compromise.
- `DATABASE_URL` — PostgreSQL connection string; the role used by the app must NOT be a superuser.
- `NODE_ENV=production` — enables Secure cookies and the `__Secure-` cookie prefix.
- Optional integrations: `RESEND_API_KEY` (email), `PAYSTACK_SECRET_KEY`/`PAYSTACK_PUBLIC_KEY` (billing), AI provider key, `STORAGE_BUCKET` (object storage). Unset optional keys degrade gracefully (truthful NOT_CONFIGURED states in `/admin/system/health`).

## 2. Database setup

```bash
npm ci
npx prisma migrate deploy        # applies the full migration chain
node scripts/create-admin.ts     # bootstrap the first SUPER_ADMIN (reads env)
```

## 3. Build & start

```bash
npx next build
npx next start -p 3000           # or run behind systemd / PM2 / PaaS process manager
```

## 4. Reverse proxy / TLS

Terminate HTTPS at a reverse proxy (Caddy/Nginx) or the platform. HSTS is already sent by the app.
- Domain → proxy → `http://127.0.0.1:3000`.
- Forward `X-Forwarded-Proto: https` so `trustHost` and secure cookies behave correctly; set `AUTH_TRUST_HOST=true` only when behind a trusted proxy.

## 5. Webhook configuration (Paystack)

- Webhook URL: `https://<domain>/api/webhooks/paystack`.
- The same `PAYSTACK_SECRET_KEY` as transaction verification; signatures are HMAC-verified with timing-safe comparison.
- Confirm the endpoint is reachable without auth and returns 200 quickly (webhooks are processed inline — no job queue).

## 6. Health checks

- Liveness: `GET /api/health` → `{"status":"ok","database":"up"}` (no auth, no internals). Wire to uptime monitor/orchestrator probes.
- Readiness/admin view: `/admin/system/health` (auth required).

## 7. Backups

Schedule nightly backups per docs/backup-strategy.md; a backup is only valid after `scripts/verify-restore.mjs` passes on an isolated database.

## 8. Rollback procedure

1. Redeploy the previous release artifact (`git checkout <previous-tag> && npx next build && restart`) — schema stays compatible because migrations are additive.
2. If a rollback must revert schema: NEVER edit history — restore the last verified backup (docs/disaster-recovery.md) and redeploy the matching release.
3. Check `/api/health` + a signed-in smoke test after any rollback.

## 9. Deployment checklist

- [ ] `.env` complete; secrets only on the server; `.env` not committed
- [ ] `prisma migrate deploy` clean
- [ ] `npx tsc --noEmit`, lint, tests green on the deployed commit
- [ ] HTTPS + secure cookies verified (check `Set-Cookie: __Secure-authjs.session-token`)
- [ ] Paystack webhook returns 200 and creates a verified payment end-to-end (sandbox test)
- [ ] `/api/health` green; `/admin/system/health` shows expected NOT_CONFIGURED states for unset integrations
- [ ] Nightly backup scheduled; restore verification executed
- [ ] Audit log entries appear for admin actions (spot check)
