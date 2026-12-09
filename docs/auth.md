# Authentication

Phase 03 scope: registration, login, logout, forgot/reset password, email verification, session
invalidation and remember-me. All flows are implemented server-side; the forms only provide fast
client-side feedback with the same Zod schemas. Google OAuth is an optional additive provider
(see below) — credentials remain the primary flow.

## Flows

### Registration — `/register`

- Fields: full name, email, password, **confirm password**, terms/privacy acceptance.
- Zod validation (`registerSchema`) on the client **and** re-validated in the server action.
- Email normalized to lowercase; password hashed with bcrypt (cost 12).
- Duplicate accounts: the response is **identical** to a successful registration
  (anti-enumeration) — same redirect to `/login?registered=1`, same notice text.
- A welcome notification is created for genuinely new accounts.
- A verification token is generated for new accounts (see Email verification below).

### Login — `/login`

- Email + password; uniform error for unknown email / wrong password / non-`ACTIVE` account
  (bcrypt dummy-hash compare keeps timing uniform).
- **Remember me**: checked (default) → session valid 30 days; unchecked → valid **12 hours**.
  Implementation: Auth.js fixes the cookie/JWT expiry to `session.maxAge` (30 d), so the deadline
  is enforced with a `sessionExpiresAt` JWT claim checked in the `jwt` callback — the session
  server-side dies after 12 h even though the cookie lingers.
- Redirects honour a `callbackUrl` that must be a same-origin relative path (open-redirect safe).
- Rate limited: 10 attempts / 5 min per client IP.

### Google sign-in (optional) — `/login`

- Enabled **only** when both `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` are set
  (`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` accepted as aliases). Without them the button is not
  rendered and nothing fails; credentials sign-in is unaffected.
- Authorized redirect URI: `{AUTH_URL}/api/auth/callback/google`.
- Email-based account linking **is** allowed (`allowDangerousEmailAccountLinking: true`) because
  Google only returns verified addresses: a password account can also use "Continue with Google"
  for the same email, and an existing user is never duplicated.
- New Google users are created by the Prisma adapter with schema defaults (`STUDENT`/`ACTIVE`) and
  the verified Google email; they do **not** get a password hash.
- The `signIn` callback re-checks `status` so suspended/banned accounts cannot enter through OAuth,
  and records a `LOGIN_FAILURE` security event. OAuth sessions are treated as "remembered" because
  the provider has no remember-me checkbox.

### Two-factor authentication (optional TOTP) — Settings → Security

- Opt-in per user; not enforced on staff or members. Users scan an `otpauth://` QR (or enter the
  base32 key) and confirm one code to enrol, then receive ten single-use recovery codes shown once.
- Login becomes two-step: the password step only creates a 5-minute `two_factor_challenges` row and
  a signed HttpOnly cookie (`nz_2fa`). The second step accepts a 6-digit code (±1 time step) or one
  unused recovery code; Auth.js then consumes a one-time ticket and issues the session.
- Replay protection: the accepted TOTP step is stored in `lastUsedStep` and codes from that step or
  earlier are rejected. Five wrong codes end the challenge.
- Secrets are encrypted at rest (AES-256-GCM via `TOTP_ENCRYPTION_KEY`, falling back to
  `AUTH_SECRET`); recovery codes are stored as peppered HMAC digests.
- Disabling or replacing recovery codes requires the current password; disabling additionally
  requires a live code or recovery code.
- Google sign-in is refused for accounts with a confirmed authenticator (the session would otherwise
  skip the second factor); the `/login` page explains this via `error=TwoFactorRequired`.
- Every change is audited (`auth.2fa_enabled`, `auth.2fa_disabled`,
  `auth.2fa_recovery_regenerated`, `auth.2fa_recovery_used`), creates a `SECURITY_ALERT`
  notification and sends a security-alert email.

### Owner accounts (always SUPER_ADMIN)

`nazirumar888@gmail.com` is a baked-in owner in `src/modules/auth/superuser.ts`; additional owner
addresses can be listed in `SUPERUSER_EMAILS`. `getCurrentUser` (and the JWT callback) resolve those
**verified** emails to `SUPER_ADMIN` regardless of the stored role, so an accidental demotion or a
fresh database cannot lock the owner out. Unverified addresses never qualify, so nobody can claim
an owner email simply by registering it.

### Logout

`signOutAction` (Auth.js `signOut`) clears the session cookie and redirects to the public home
page. Expired/invalid sessions redirect to login through the standard guards.

### Forgot password — `/forgot-password`

- Rate limited per IP (5/30 min) **and** superseding: requesting a new link marks previous unused
  tokens used.
- Token: 32 random bytes (base64url), **only its SHA-256 hash is stored** (single-use, 30 min
  expiry) in `password_reset_tokens`.
- Response is **generic** — it never reveals whether the account exists.
- Email goes through the provider interface (`src/lib/email`). When `RESEND_API_KEY` is not
  configured the provider is a no-op that logs (never fakes) delivery:
  - **non-production**: the response includes the reset URL as a labelled *development fallback*
    so local/E2E flows can complete.
  - **production**: the response says delivery is not configured; no link is exposed.

### Reset password — `/reset-password?token=…`

- Validates hash + expiry + single use; sets the new bcrypt hash; marks the token used.
- Bumps `User.sessionVersion` → **every existing JWT session is invalidated immediately**.
- Creates a SECURITY_ALERT notification and an audit-log entry; redirects to
  `/login?passwordReset=1`.

### Email verification — `/verify-email?token=…`

- Tokens in `email_verification_tokens` (SHA-256 hashed, single-use, 24 h).
- Purposes: `verify` (signup) and `email_change` (pending address stored in `pendingEmail`).
- Users can sign in while unverified; a dashboard banner offers a rate-limited **Resend
  verification** action (5/30 min). Sensitive actions — email change and account deletion —
  require a verified address.
- On success: `emailVerified` set (for email change the address is swapped atomically and
  sessions are invalidated), redirect with an honest query notice.

### Email change — Settings → Account

Requires verified email + current password; creates an `email_change` token delivered to the
**new** address; the swap happens only when that link is confirmed; clash re-checked at confirm
time. Confirmation mail also logged by the no-op provider (dev fallback link in non-production).

### Password change — Settings → Security

Requires current password; new password rules identical to registration; bumps
`sessionVersion` and signs the user out everywhere; audit + notification + (attempted) alert
email.

### Account deletion — Settings → Delete account

Requires verified email, password re-authentication and typing `DELETE`. Cascades remove all
user-owned records; the audit entry is written **before** deletion (`actor_id` has no FK and
survives).

## Session invalidation model

`User.sessionVersion` (int, default 0) is stamped into the JWT at sign-in (`sv` claim). The
`jwt` callback re-checks it against the database on every request - a mismatch (or a deleted
account) yields an empty token, i.e. no session. Bumped by: password change, password reset,
email change, "sign out everywhere" (`POST /api/me/sessions`).

Auth.js treats **any error thrown by the `jwt` callback** as an invalid token and deletes the
session cookies, so that callback only rejects a session when the database *answers*. A
transient database failure is logged (`app:auth`, "session revalidation skipped") and the
already-signed token is kept; the failure surfaces as an honest server error on that request
instead of a silent sign-out. When a session really has ended, the guard redirects to
`/login?callbackUrl=…&reason=session` (the page the user asked for, kept by the edge guard) and
the login page explains why they are being asked to sign in again.

Cookie naming follows the real origin: `__Secure-authjs.session-token` (Secure) only when
`AUTH_URL` is https (or `AUTH_URL` is unset and the build is production); a plain-HTTP origin
gets `authjs.session-token`, because browsers silently drop Secure cookies on http and the user
would be signed out on every page. Both names, and Auth.js's chunked `…session-token.0/1` parts,
count as a session cookie in the edge guard.

## What is intentionally NOT here

- **No live email delivery** until `RESEND_API_KEY` is configured (see `docs/setup.md`); the
  no-op provider logs and reports honestly instead of pretending.
- **No per-device revocation list** — sessions are signed JWTs, so the Security section
  shows the current session and offers "sign out everywhere" instead of per-device revocation.
- **No OAuth providers beyond Google** — the adapter is ready, but each extra provider needs its
  own credentials and review.
