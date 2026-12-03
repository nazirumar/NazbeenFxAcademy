# Admin security model

- **Authorization**: every admin page re-verifies role via `requireMinimumRole`; every service re-checks permissions; client state is never trusted. IDOR is structurally prevented (permission-scoped queries; no client-owned object references).
- **Audit**: append-only `audit_log` (no update/delete API exists). `writeAudit` records actor, action, target, outcome, reason, correlationId. Phase 14 additions: settings/flag changes, approval requests/decisions, security-event reviews, export generation/downloads, announcements, admin notes.
- **Two-person control**: SUPER_ADMIN grants and flag-enablement require explicit second-person confirmation (approval request or typed CONFIRM). Self-approval is denied and audited.
- **Security events**: recorded on login failures (reason withheld — uniform rejection preserved), non-active account attempts, password-reset completion, email verification, role changes. Severity HIGH events surface in `/admin/overview` warnings until reviewed. This is a review ledger, **not** an IDS.
- **Sessions**: Auth.js v5 with JWT strategy — cookie-only sessions; there is no server-side session store to revoke. Compromised-session response: change the user's status (blocks all sign-ins) and rotate `AUTH_SECRET` for global invalidation (JWTs embed a sessionVersion; password resets bump it).
- **Data protection**: exports whitelist columns, mask emails (`ab***@t***`), neutralize CSV formula injection (`= + - @` prefixes); health checks never expose credentials, hostnames or raw errors; webhook payloads are never rendered; admin notes are ADMIN-only and audited.
- **Rate limits**: announcements (1 per admin / 10 min), existing login/rate-limit infrastructure unchanged.
