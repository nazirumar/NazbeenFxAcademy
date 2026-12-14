# Nazbeen Academy

**Learn the market. Master your process.**

Nazbeen Academy is a Forex **education and trading-technology platform** built for discipline:
structured courses, learning paths, historical market practice, a trading journal with
performance analytics, risk-management tools, live learning sessions, mentorship, community
discussion — and honest performance review.

> **Responsible-education notice:** Nazbeen Academy provides education only. Nothing in the
> product or this repository is financial advice, and trading foreign exchange carries a high
> risk of loss. The platform never promises profits, guaranteed returns, or trading success, and
> it does not sell signals, bots or managed accounts.

---

## Project overview

The platform serves three audiences from one Next.js application:

- **Students** — public marketing site, course academy, personal workspace
  (`/dashboard`) with journal, AI assistants, learning progress, live sessions and community.
- **Instructors & mentors** — application-gated workspaces for teaching, assessment,
  mentorship programs and appointments (`/dashboard/teaching`, `/dashboard/mentorship`),
  including calculated monthly earnings statements from verified payments (statements only —
  the platform never executes payouts).
- **Administrators** — content, billing, moderation, permissions, health and audit
  tooling under `/admin`, with every privileged change audited.

Development is organised in numbered phases (01A foundation → 15 production readiness). The
status board and per-phase details live in [docs/roadmap.md](docs/roadmap.md).

## Platform features (shipped)

- **Public website** — academy catalog (`/academy`), resources, tools, pricing, legal and
  contact pages, all with honest availability states (no dead buttons, no fake data). Contact
  submissions are persisted in the database before any email attempt and triaged at
  Admin → Messages.
- **Auth & workspace** — registration, login with remember-me, forgot/reset password, email
  verification, email/password change, account deletion; anti-enumeration uniform responses;
  optional TOTP two-factor authentication with single-use recovery codes; student dashboard with
  real stats, study-time tracking (server-side anti-inflation) and notification center.
- **Course engine** — modules, lessons, enrollments, quizzes and instructor grading;
  published-course catalog with enrollment lifecycle; completion certificates with public
  verification, shareable links and downloadable QR-coded PDFs.
- **Billing & memberships** — Paystack checkout, monthly and annual plans, server-priced
  discount coupons, gift memberships, webhook-driven lifecycle (idempotent), billing history.
  Checkout is closed honestly when provider keys are not configured.
- **Trading tools** — position/risk calculators, session clock, economic calendar
  (Finnhub-backed, truthful "not connected" state without a key).
- **Trading journal** — trade entries, screenshots (ownership-checked attachments route),
  CSV import/export (including column mapping from broker/platform exports), deterministic
  performance analytics, AI journal assistant (provider adapter: OpenAI-compatible / Groq / local).
- **Installable PWA** — web app manifest, installable standalone window, offline notice page,
  and optional browser web push that mirrors in-app notifications (VAPID-gated; honest
  "not configured" state without keys).
- **AI tutor** — personalized learning assistant with knowledge retrieval (pg_trgm +
  full-text GIN indexes), topic library, quizzes; shows a truthful "not configured" state
  without a provider.
- **Community** — discussion threads, reactions, moderation and report tooling,
  settings-controlled availability.
- **Live learning** — live sessions with resources, attendance and reminder sweeps.
- **Learning progress & gamification** — learning paths with strict prerequisites,
  evidence-based skill ladder, append-only XP ledger, achievements, DST-safe streaks.
- **Instructors & mentors** — audited instructor applications, scoped course assignments,
  mentorship programs with transactional capacity enrollment, availability rules and
  DST-safe appointments, moderated feedback.
- **Admin operations** — student management, role changes with last-super-admin lockout,
  permissions matrix, health monitoring (`/admin/system/health`), audit log, webhook event
  monitor, backup tooling with an executed restore verification, and an optional Telegram owner
  bot (`/status`, `/stats`, `/messages`, `/activity` plus contact alerts; signed webhook,
  single-chat allowlist).

## Technology stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, React 19, Turbopack) |
| Language | TypeScript 5, strict mode (+ `noUncheckedIndexedAccess`) |
| Styling | Tailwind CSS 4 + shadcn/ui (Nova preset) + Lucide icons |
| Database | PostgreSQL + Prisma ORM 6 |
| Auth | Auth.js (next-auth v5), credentials provider, JWT sessions |
| Validation | Zod 4 (env, forms, actions) |
| Forms | React Hook Form + @hookform/resolvers |
| Tests | Vitest + Testing Library (unit/integration), Playwright (E2E) |
| Quality | ESLint (next config), Prettier + tailwindcss plugin |
| CI | GitHub Actions (typecheck, lint, migrations + tests on Postgres 17, audit, build, E2E) |

## Architecture overview

```
src/
  app/
    (marketing)/        public pages (academy, pricing, resources, tools, legal, contact)
    (auth)/             login / register / forgot-password
    (dashboard)/        authenticated student area (guarded in layout)
    admin/              admin area (role-guarded)
    api/                REST surface (uniform envelope, Zod-validated)
  proxy.ts              edge route guard (Next 16 proxy)
  modules/              business logic by domain (server actions + queries)
  lib/                  env (fail-fast), db, logger, rate-limit, authorization, security/
  components/           ui/, marketing/, dashboard/, admin/, forms/, shared/
  config/               site, navigation, marketing content
prisma/                 schema (~125 tables), migrations, idempotent seeds
scripts/                ops tooling (admin bootstrap, backup/restore verification, indexes)
tests/
  unit/                 Vitest + Testing Library
  e2e/                  Playwright suites
docs/                   architecture, database, security, per-phase design notes
```

Key decisions are documented in [docs/architecture.md](docs/architecture.md); the data model in
[docs/database.md](docs/database.md); security decisions in [docs/security.md](docs/security.md).

## Prerequisites

- **Node.js ≥ 20.9** (LTS) and **npm**
- **PostgreSQL ≥ 14** running locally (CI uses PostgreSQL 17)
- Optional: Resend account (email), Paystack keys (billing), AI provider key (tutor), Finnhub
  key (economic calendar) — every integration degrades to an honest "not configured" state.

## Local installation

```bash
# 1. Clone and install (postinstall runs prisma generate)
git clone https://github.com/nazirumar/NazbeenFxAcademy.git
cd NazbeenFxAcademy
npm install

# 2. Create your .env from the template, then edit values
cp .env.example .env
#   - set DATABASE_URL to your local PostgreSQL
#   - generate AUTH_SECRET:  openssl rand -base64 32
```

## Environment configuration

Copy `.env.example` → `.env` and fill in. Required server variables are validated at startup
by `src/lib/env.ts` (Zod) — the app **fails fast** with a readable error instead of
misbehaving later. Secrets are never exposed to the client bundle; `src/lib/env.ts`,
`src/lib/db.ts` and `src/lib/auth.ts` are all `server-only`.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `AUTH_SECRET` | yes | Session signing key — `openssl rand -base64 32` |
| `AUTH_URL` / `AUTH_TRUST_HOST` | optional | Behind a proxy/CDN or dev tunnel |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | optional | Google sign-in (button appears only when both are set) |
| `SUPERUSER_EMAILS` | optional | Extra verified emails that are always SUPER_ADMIN (primary owner is built in) |
| `RESEND_API_KEY`, `EMAIL_FROM` | optional | Email transport (verification/reset, reminders, weekly digest) |
| `CRON_SECRET`, `APP_URL` | optional | Bearer secret + public origin for `/api/cron/*` |
| `CRON_JOB_ORG_API_KEY` | optional | Only read by `npm run cron:setup` |
| `PAYSTACK_SECRET_KEY`, `APP_URL` | optional | Paystack checkout + webhook |
| `AI_PROVIDER`, `AI_API_KEY`, … | optional | AI journal assistant + tutor |
| `FINNHUB_API_KEY` | optional | Economic calendar |
| `JOURNAL_UPLOAD_DIR`, `LIVE_RESOURCE_DIR` | optional | Server-side upload roots (dev default `.data/`) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | optional | Browser web push (generate with `npx web-push generate-vapid-keys`) |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_SUPERUSER_CHAT_ID`, `TELEGRAM_WEBHOOK_SECRET` | optional | Owner bot: contact alerts + `/status`, `/stats`, `/messages`, `/activity` in one chat (`npm run telegram:setup -- --set-webhook`) |
| `LIVE_REMINDER_CRON_SECRET` | optional | Legacy alias for the reminder sweep endpoint |
| `STORAGE_*` | optional | Future object-storage provider |
| `SEED_DEMO_DATA` | dev flag | Only when `true` does the seed create demo data |
| `LOG_LEVEL` | optional | `debug \| info \| warn \| error` |

## Database setup & Prisma migrations

```bash
npm run db:generate      # generate the Prisma client (also runs on postinstall)
npm run db:migrate       # prisma migrate dev — create/apply migrations locally
npm run db:deploy        # prisma migrate deploy — CI & production
npm run db:seed          # idempotent seed (no-op unless SEED_DEMO_DATA=true)
npm run db:studio        # Prisma Studio
```

Seed demo data is dev-only and off by default. After applying migrations on a fresh database
for the tutor feature, run `npx tsx scripts/apply-phase09-indexes.ts` once (pg_trgm +
full-text GIN indexes). Backup and restore verification:

```bash
node scripts/backup-db.mjs       # JSONL backup + SHA256 manifest
node scripts/verify-restore.mjs  # restore into a probe DB and verify every table
```

## Development commands

```bash
npm run dev              # dev server (Turbopack) on http://localhost:3000
npm run lint             # ESLint
npm run typecheck        # tsc --noEmit
npm run format           # Prettier write (format:check to verify)
```

## Testing commands

```bash
npm run test             # Vitest unit + integration tests
npm run test:watch       # Vitest watch mode
npm run test:e2e         # Playwright (public + guard suites, no DB needed)
E2E_WITH_DB=1 npm run test:e2e    # + register/login/admin flows (needs DB)
E2E_PROD=1 npm run test:e2e      # E2E against the production build
```

The DB-dependent suites self-skip with a clear message when no database is reachable —
they never fail spuriously. E2E drives the dev server on port 3100 (`allowedDevOrigins`
covers 127.0.0.1; see next.config.ts).

## Production build

```bash
npm run build            # runs prisma generate first, then next build
npm run start            # serve the production build (expects migrations applied)
```

## Deployment notes

- Deployment is **not automated** — a step-by-step checklist lives in
  [docs/production-deployment.md](docs/production-deployment.md) (env setup, migrations,
  admin bootstrap, webhook smoke test, health verification).
- Run `npm run db:deploy` before `npm run start`; the build does not touch the database.
- Create the first admin with `npm run admin:create` (env-var credentials; refuses to run
  in production without `ALLOW_PRODUCTION_ADMIN_CREATE="true"`).
- Liveness probe: `GET /api/health` (status booleans only); admin readiness:
  `/admin/system/health`.
- Neon platform services (Postgres, AI Gateway, Object Storage, Auth, Functions, Realtime)
  are wired through optional env vars; see [docs/neon.md](docs/neon.md).
- **Known honest limitations** (see docs/phase-15-production-readiness.md): email transport
  needs `RESEND_API_KEY`; billing needs Paystack keys + webhook smoke test; NDPA legal
  review is required before launch; recurring scheduled backups and off-site storage need
  deployment infrastructure; a full accessibility audit remains open.

## Security notes

- Security headers on every response (HSTS in production, frame-ancestors none, etc.) and a
  nonce-based Content-Security-Policy set per page request by `src/proxy.ts` — no
  `unsafe-inline` for scripts in production (docs/security.md).
- Rate-limit breaches are recorded as `RATE_LIMIT_HIT` security events and forwarded to the
  owner Telegram chat, throttled per policy and subject. Reviewed events older than 180 days
  and expired limiter counters are pruned by the daily `retention` cron job.
- Rate limiting on authenticated APIs with per-deployment overrides (`RATE_LIMIT_*`); counters are
  shared across instances via the `rate_limit_buckets` table (or Upstash when configured), so a
  serverless deployment cannot multiply limits per instance.
- RBAC permission matrix enforced server-side; every privileged admin action is audited.
- Secrets stay server-side (`server-only` modules); `.env*` files are git-ignored;
  `.env.example` carries placeholders only. Never commit real credentials.
- Uploaded files live outside the web root (`.data/` by default), are served only through
  ownership-checked routes, and are excluded from Git.
- Session revocation is architectural: JWT sessions; incident response is status change +
  `AUTH_SECRET` rotation (documented in docs/data-protection.md).

## Contributing

1. Branch from `main` (`feature/<topic>` or `phase-<n>-<topic>`); keep PRs focused.
2. Before opening a PR, run: `npm run lint && npm run typecheck && npm run test`.
3. Follow the working conventions in [AGENTS.md](AGENTS.md) — no feature appears in the UI
   before it works server-side; every phase ships tests and documentation updates.
4. Never commit secrets, `.env` files, database dumps or user uploads.
5. PRs are reviewed against the repository's education-first principles (see
   [docs/roadmap.md](docs/roadmap.md) — standing principles).
