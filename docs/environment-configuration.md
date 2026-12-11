# Environment configuration

Validated at runtime by `src/lib/env.ts` (Zod). Server-only values are never sent to the browser; `NEXT_PUBLIC_*` values are the only client-visible ones.

## Required

| Variable | Purpose | Exposure |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string (Prisma) | server-only |
| `AUTH_SECRET` | Auth.js JWT signing | server-only, 32+ bytes |

## Conditionally required (feature flags by configuration)

| Variable | Enables | When unset |
|---|---|---|
| `RESEND_API_KEY` | Email transport | email no-op; UI states "not configured" truthfully |
| `EMAIL_FROM` | Sender identity for outbound email | provider default/sender identity required by Resend |
| `CONTACT_INBOX_EMAIL` | Recipient of contact-form alerts | messages are still stored and readable in Admin → Messages; no alert email |
| `TOTP_ENCRYPTION_KEY` | At-rest key for 2FA secrets | falls back to `AUTH_SECRET` (rotating `AUTH_SECRET` invalidates enrolled authenticators) |
| `PAYSTACK_SECRET_KEY` + `PAYSTACK_PUBLIC_KEY` | Billing/webhooks | billing init/verify unavailable |
| AI provider key (`ZAI_API_KEY`/`OPENAI_API_KEY` per provider docs) | AI tutor/journal generation | AI features show truthful "no provider configured" |
| `STORAGE_BUCKET` (+ keys) | Object storage | local storage fallback |
| `TELEGRAM_BOT_TOKEN` + `TELEGRAM_SUPERUSER_CHAT_ID` | Owner bot: contact alerts + read-only `/status`, `/stats`, `/messages`, `/activity` | no messages sent; the health page reports "not configured" |
| `TELEGRAM_WEBHOOK_SECRET` | Authenticates Telegram's webhook (`X-Telegram-Bot-Api-Secret-Token`) | webhook refuses every update with 503; outbound alerts still work |

## Optional tuning

| Variable | Default | Notes |
|---|---|---|
| `AUTH_TRUST_HOST` | true in dev | set `true` in production only behind a trusted proxy |
| `AUTH_LOGIN_RATE_LIMIT` / `AUTH_REGISTER_RATE_LIMIT` | 10 / 5 per 5 min | brute-force protection |
| `RATE_LIMIT_DRIVER` | `postgres` in production, `memory` elsewhere | `memory` \| `postgres` \| `upstash`; Upstash is also selected automatically when its REST URL/token are set |
| `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` | unset | optional shared store (Vercel KV `KV_REST_API_*` names also work); never required |
| `LOG_LEVEL` | `info` | structured logging |
| `E2E_WITH_DB`, `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD` | unset | Playwright harness only — never set in production |

## Rules

- Never commit real `.env` files (`.env.example` documents shape only).
- CI uses clearly fake values (`ci-only-secret-not-a-real-credential`) — production secrets live only in the deployment environment.
- `NEXT_PUBLIC_*` keys must never contain secrets; anything public is readable by every visitor.
