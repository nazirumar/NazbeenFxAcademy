# Security

## Authentication

- **Auth.js v5** (next-auth beta line, the App Router release) with a credentials provider and
  JWT sessions; `AUTH_SECRET` from validated environment (≥ 32 chars).
- Passwords: **bcrypt (cost 12)** via `bcryptjs` — pure JS, no native build tools required on
  Windows. Plaintext passwords are never stored or logged.
- **Anti-enumeration**: unknown email → a bcrypt compare still runs against a fixed dummy hash,
  so response timing does not reveal account existence. Wrong-password and unknown-email produce
  the identical message ("Invalid email or password."). Registration returns the same redirect
  whether or not the email already existed.
- **Rate limiting**: login 10/5 min, register 5/30 min per client IP (first `x-forwarded-for`
  hop), implemented in `src/lib/rate-limit.ts`. Counters are **shared across instances**:
  production uses the `rate_limit_buckets` table (atomic `INSERT … ON CONFLICT` upsert over the
  existing database), Upstash Redis when `UPSTASH_REDIS_REST_URL/TOKEN` (or Vercel KV
  `KV_REST_API_*`) are set, and the in-memory store only in development/tests. If the shared store
  is unreachable the limiter degrades to per-instance limits and logs a throttled warning rather
  than failing closed. Expired rows are pruned opportunistically by the limiter.
- Login rejects non-`ACTIVE` accounts silently (same error as bad credentials).
- **Two-factor authentication (optional TOTP)** — `src/modules/auth/two-factor.ts`:
  - Users enrol from Settings → Security; nothing is forced on any role.
  - The shared secret is encrypted at rest with **AES-256-GCM** (`src/lib/security/secret-box.ts`,
    key derived via HKDF from `TOTP_ENCRYPTION_KEY`, falling back to `AUTH_SECRET`). Recovery codes
    are 75-bit, shown once, and stored only as peppered HMAC-SHA256 digests.
  - Login is two-step: the password step creates a short-lived `two_factor_challenges` row plus a
    signed HttpOnly cookie; a session is only issued after a valid TOTP code (replay-protected via
    `lastUsedStep`, ±1 window) or an unused recovery code. Auth.js consumes a one-time ticket, so a
    stolen password alone is useless.
  - Google sign-in is refused (`/login?error=TwoFactorRequired`) for accounts with a confirmed
    authenticator so the second factor cannot be bypassed.
  - Enable/disable/regenerate events are audited, notified in-app and emailed.
- **Contact form**: every submission is persisted in `contact_messages` **before** any email
  attempt, so nothing is lost when email is unconfigured or failing. Operator alerts go to
  `CONTACT_INBOX_EMAIL` (or the platform support setting) with `reply_to` set to the visitor; RFC
  2606 placeholder addresses are ignored rather than silently pretending delivery. Staff read and
  triage messages at Admin → Messages.

## Authorization (RBAC)

- Pure model in `src/modules/auth/roles.ts`: role hierarchy `STUDENT < MEMBER < MENTOR <
  INSTRUCTOR < MODERATOR < ADMIN < SUPER_ADMIN` plus an explicit permission table
  (`PERMISSIONS`). Instructors can manage courses but can never reach admin-area permissions;
  `users:promote` is SUPER_ADMIN-only.
- Server-side guards in `src/lib/authorization.ts` (`requireAuthenticatedUser`,
  `requireMinimumRole`, `requireRole`, `requirePermission`) are used in **layouts**, so every
  nested route inherits protection. The admin layout requires ADMIN rank — a signed-in student
  visiting `/admin` lands on `/access-denied` (covered by E2E).
- `getCurrentUser()` re-reads role/status/emailVerified from PostgreSQL per request: suspensions
  and role changes take effect immediately, not at next sign-in.
- Additional helpers: `isAdmin(user)` (ADMIN or above) and `canManageUser(actor, targetId)`
  (loads the target server-side; requires actor rank **strictly above** target rank and forbids
  self-management). Pure counterparts (`isAdmin`, `canManageTarget`, `isLastActiveSuperAdmin`)
  live in `modules/auth/roles.ts` and are unit-tested.
- Frontend state plays no role in authorization. Any "hidden" admin UI is cosmetic only.

### Permission matrix (Phase 03)

| Capability | STUDENT | MEMBER | MENTOR | INSTRUCTOR | MODERATOR | ADMIN | SUPER_ADMIN |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Own workspace (`/dashboard/**`, `/api/me/**`) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `students:manage` (list + status changes) | – | – | – | – | ✓ | ✓ | ✓ |
| `courses:manage` / `learning-paths:manage` | – | – | – | ✓ | – | ✓ | ✓ |
| `community:moderate` | – | – | – | – | ✓ | ✓ | ✓ |
| `payments:read` / `audit-logs:read` / `platform:*` | – | – | – | – | – | ✓ | ✓ |
| **Role assignment** (`users:promote`) | – | – | – | – | – | – | ✓ |

Status/role change rules enforced server-side (`modules/admin/service.ts`, double-checked after
the caller's guard): actor rank strictly above target; nobody manages their own account; only
SUPER_ADMIN changes roles; the **last active SUPER_ADMIN** cannot be demoted/suspended/banned;
every privileged change writes an `audit_logs` entry (actor, target, from → to, reason) and
notifies the target user.

### Session revocation

JWTs carry a `sessionVersion` snapshot re-checked against the DB on every request; password
changes/resets, email changes and "sign out everywhere" bump it, killing all existing tokens
immediately. "Remember me" (30 d) vs short sessions (12 h) are enforced with a
`sessionExpiresAt` claim — see `docs/auth.md`.

## Edge guard

`src/proxy.ts` (Next 16 proxy, ex-middleware) checks cookie presence only — no secrets, no DB —
and cannot be tricked into granting access (see `tests/e2e/guards.spec.ts` for the forged-cookie
test).

## Input validation

Zod validates every boundary:

- Environment (`src/lib/env.ts`, fail-fast at boot)
- Auth forms/actions (shared schemas, client + server)
- Redirect targets: `callbackUrl` must be a same-origin relative path (`safeCallbackUrl`),
  preventing open redirects.
- Timezones are validated against the runtime IANA list (`Intl.supportedValuesOf("timeZone")`).
- API bodies are parsed with `parseJsonBody` + per-endpoint schemas; unknown keys are stripped
  (`/api/me/profile` cannot be used to change role or status — covered by E2E).

## Tokens & anti-enumeration (Phase 03)

- Password-reset and email-verification tokens: 32 random bytes (base64url), stored **hashed**
  (SHA-256), single-use, expiring (reset 30 min, verification 24 h); requesting a new token
  supersedes previous unused ones.
- Forgot-password responses are identical whether or not the account exists; a dev-only
  fallback link is surfaced **only** outside production when no email transport is configured —
  production responses never expose links (see `docs/auth.md`).
- Registration keeps the uniform anti-enumeration response for duplicate emails.

## Transport & headers

`next.config.ts` sets on every response:

- `Content-Security-Policy` (`default-src 'self'`, no framing, no objects, `form-action 'self'`)
- `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy` (camera/microphone/geolocation/payment/usb denied)
- `Cross-Origin-Opener-Policy: same-origin`, `X-DNS-Prefetch-Control: off`
- `Strict-Transport-Security` in production builds

**Known trade-off:** CSP script/style directives include `'unsafe-inline'` because Next.js
injects inline bootstrap code and the app does not yet produce nonces. A nonce-based strict CSP
is scheduled for the hardening phase; `'unsafe-eval'` is added in dev only.

## Secrets

- `.env` is gitignored; `.env.example` documents every variable without real values.
- `src/lib/env.ts`, `src/lib/db.ts`, `src/lib/auth.ts`, `src/lib/email`, `src/lib/authorization`
  are marked `server-only` — importing them from client code is a build error.
- Secrets are validated but never logged; `src/lib/logger.ts` redacts keys matching
  `password|secret|token|authorization|cookie|credential` patterns.
- Error boundaries (`error.tsx`, `global-error.tsx`) show generic messages + a digest reference;
  stack traces never reach end users.
- The Telegram webhook requires `TELEGRAM_WEBHOOK_SECRET` and compares Telegram's
  `X-Telegram-Bot-Api-Secret-Token` header in constant time; unsigned or mismatched updates get
  401/503 and updates from any chat other than `TELEGRAM_SUPERUSER_CHAT_ID` are ignored. The bot
  token is never logged, returned or included in errors.

## Audited dependency posture

- bcryptjs (pure JS) instead of native bcrypt/argon2 — no node-gyp attack surface on install.
- No remote-font runtime fetches; `next/font` self-hosts Geist at build time.
- `poweredByHeader: false`; no telemetry of user data.

## Residual risks / next steps

1. ~~In-memory rate limiter~~ — shipped: shared Postgres counters (Upstash when configured).
   Residual: a shared store outage degrades to per-instance limits (logged, throttled).
2. Nonce-based CSP + SRI review → hardening phase.
3. Live email delivery still requires `RESEND_API_KEY`; until then reset/verification flows use
   the honest, dev-only fallback (never available in production).
4. JWT sessions cannot list per-device sessions — "sign out everywhere" is the supported
   revocation primitive; a Redis session registry would enable per-device revocation.
5. Audit log is append-only in-table; export/retention policy comes with the hardening phase.
