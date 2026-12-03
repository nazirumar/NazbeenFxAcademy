# Operational health monitoring

**Admin view** (`/admin/system/health`, `health:view`): components with the five-state model —
- Database: real `SELECT 1` with latency; failure shown as UNAVAILABLE without internals.
- Email transport: HEALTHY when `RESEND_API_KEY` is present, otherwise NOT_CONFIGURED (no network probe; delivery truth is reported, never faked).
- Paystack: configuration presence; verification happens through signed webhooks, not polling.
- AI provider: key presence (`ZAI_API_KEY`/`OPENAI_API_KEY`).
- File storage: existing storage driver configuration.
- Background jobs: NOT_CONFIGURED — the app processes webhooks inline; no job system exists.
- Recent errors (24h): count of audited FAILURE events (DEGRADED <10, UNAVAILABLE ≥10).

**Public liveness** (`/api/health`, no auth): `{ status: ok|degraded, database: up|down }` only — safe for uptime monitors.

**Deployment notes**: health checks use short timeouts and never call external provider APIs; uptime/version come from the running process. No APM/monitoring infrastructure was added (the project does not need it); the view is a truthful snapshot, regenerated per request.
