# Setup guide

Everything here works on **Windows 10/11, macOS and Linux** without Docker.

## 1. Prerequisites

| Tool | Version | Check |
| --- | --- | --- |
| Node.js | **≥ 20.9 (LTS)** — Phase 01A was verified on Node 24 LTS | `node -v` |
| npm | ≥ 10 (ships with Node) | `npm -v` |
| Git | any recent | `git --version` |
| PostgreSQL | **14 or newer, running locally** | `psql --version` |

### Installing PostgreSQL on Windows 10/11 (no Docker needed)

1. Download the official installer from
   [postgresql.org/download/windows](https://www.postgresql.org/download/windows/) (EDB builds).
2. Run the installer:
   - Remember the `postgres` superuser password you set.
   - Keep the default port **5432**.
   - Let the installer register the **Windows service** (auto-start) and install `Stack Builder`
     only if you want it — it is not required.
3. Add PostgreSQL to your `PATH` (installer offers this) so `psql` works in any terminal.
4. Create the app database — open **SQL Shell (psql)** or PowerShell:

   ```powershell
   # Using psql (it will prompt for the postgres password)
   psql -U postgres -c "CREATE DATABASE nazbeen_academy;"
   ```

   Prefer a dedicated role (recommended):

   ```powershell
   psql -U postgres -c "CREATE ROLE nazbeen LOGIN PASSWORD 'choose-a-local-dev-password';"
   psql -U postgres -c "CREATE DATABASE nazbeen_academy OWNER nazbeen;"
   ```

5. Your `DATABASE_URL` is then:

   ```
   postgresql://nazbeen:choose-a-local-dev-password@localhost:5432/nazbeen_academy?schema=public
   ```

### Installing PostgreSQL on macOS

```bash
brew install postgresql@16 && brew services start postgresql@16
createdb nazbeen_academy
```

### Installing PostgreSQL on Debian/Ubuntu Linux

```bash
sudo apt update && sudo apt install -y postgresql
sudo -u postgres createuser --superuser "$USER"
createdb nazbeen_academy
```

> Docker is **not required** for development, but a container works too if you already use it
> (`-e POSTGRES_PASSWORD=... -p 5432:5432`).

## 2. Install the project

```bash
git clone <repository-url> nazbeen-academy
cd nazbeen-academy
npm install
```

`npm install` also runs `prisma generate` (postinstall) to produce the typed client.

## 3. Configure environment variables

```powershell
copy .env.example .env        # Windows
# cp .env.example .env       # macOS/Linux
```

Edit `.env`:

1. **DATABASE_URL** — the PostgreSQL string from step 1.
2. **AUTH_SECRET** — generate a strong value:
   - Windows PowerShell: `[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }))`
     (or use Node: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`)
   - macOS/Linux: `openssl rand -base64 32`

The app validates the environment at startup and exits with a readable error listing every
missing/invalid variable — nothing else needs to be configured in Phase 01A.

## 4. Create the database schema

```bash
npm run db:migrate
```

This applies `prisma/migrations/*` to your database and regenerates the Prisma client. On a
fresh database it also creates the migration history.

## 5. (Optional) seed demo data — development only

```bash
# PowerShell:  $env:SEED_DEMO_DATA="true"; npm run db:seed
# bash:        SEED_DEMO_DATA=true npm run db:seed
```

Creates one demo student account (`demo.student@nazbeen.example`, dev-only password printed by
the script, override with `SEED_DEMO_PASSWORD`). The seed is **idempotent** and **never creates
admin accounts**. Do not enable `SEED_DEMO_DATA` outside development.

## 6. Create your first admin account

```bash
# PowerShell
$env:ADMIN_EMAIL="you@example.com"; $env:ADMIN_PASSWORD="a-strong-password-1"; npm run admin:create

# bash
ADMIN_EMAIL="you@example.com" ADMIN_PASSWORD="a-strong-password-1" npm run admin:create
```

Credentials are passed as environment variables (not CLI arguments) so they stay out of shell
history. The script promotes an existing user or creates a new one, refuses to demote an existing
SUPER_ADMIN, and refuses production unless `ALLOW_PRODUCTION_ADMIN_CREATE="true"` is set.

## 7. Run the app

```bash
npm run dev
```

Open http://localhost:3000 — homepage, Courses, Pricing, About, register/login, and (when signed
in) the dashboard at `/dashboard` and the admin area at `/admin`.

## 7b. Email delivery (Resend)

Password reset, email verification and every outbound message go through one transport in
`src/lib/email/index.ts`. Without configuration it is an honest no-op:

- It logs "message not delivered" — it never pretends an email was sent.
- Outside production (`NODE_ENV` ≠ `production`), the UI surfaces the one-time link as a clearly
  labelled **development fallback** so local flows (and E2E) can complete.
- In production without configuration, responses state that delivery is not configured; links
  are never exposed in the UI or API.

To send real email, create a Resend account, verify a sending domain, and set:

```dotenv
RESEND_API_KEY="re_..."
EMAIL_FROM="Nazbeen Academy <no-reply@your-domain.com>"
APP_URL="https://your-domain.com"
```

`EMAIL_FROM` must belong to a verified Resend domain. The `onboarding@resend.dev` sandbox address
only delivers to the Resend account owner's own address, so it is useful for a first smoke test
but not for members.

Verify actual delivery from **Admin → System → Health → “Send test email”**. That action sends a
real message and shows Resend's own answer (including "domain is not verified"). Each admin is
rate-limited to one test per minute.

The weekly progress digest and subscription notices are only emailed to members who enabled
`notifyEmail` in their preferences. The in-app notification is always written.

## 7c. Scheduled jobs (cron-job.org)

The app never schedules itself. Four idempotent endpoints do the recurring work:

| Endpoint | Cadence (Africa/Lagos) | What it does |
| --- | --- | --- |
| `GET/POST /api/cron/live-reminders` | every 10 minutes | delivers due live-session reminders (24h/1h/15m) in-app and by email |
| `GET/POST /api/cron/subscriptions` | daily 06:00 | marks paid-through periods EXPIRED and sends renewal/expiry notices |
| `GET/POST /api/cron/weekly-digest` | Mondays 07:00 | one digest per active member per week, from real activity rows |
| `GET/POST /api/cron/retention` | daily 03:30 | deletes reviewed security events older than 180 days and expired rate-limit counters |

All four require:

```
Authorization: Bearer $CRON_SECRET
```

Set `CRON_SECRET` (at least 16 characters, e.g. `openssl rand -base64 32`) and a public
`APP_URL`; requests are refused when either is missing. Jobs are safe to retry: reminders are
deduped by a unique `(session, user, kind)` row, renewals by recent notifications, and digests by
the week's existing notification.

### Automatic setup

1. Create an API key at <https://console.cron-job.org> → Settings.
2. Add it and the secret to `.env`:

```dotenv
CRON_JOB_ORG_API_KEY="..."
CRON_SECRET="..."
APP_URL="https://your-domain.com"
```

3. Run:

```bash
npm run cron:setup -- --dry-run   # show what would change
npm run cron:setup                # create/update the four jobs
```

The script matches jobs by title, so re-running updates instead of duplicating. It refuses to run
against `localhost`/private addresses because cron-job.org cannot reach them.

### Deployed hosting

Jobs call the public origin, so the hosting project must have the same values the setup script
used. On Vercel: **Project → Settings → Environment Variables** (Production, then **Redeploy** —
existing deployments keep the old environment):

| Variable | Value |
| --- | --- |
| `CRON_SECRET` | the same secret as local `.env` |
| `APP_URL`, `NEXT_PUBLIC_APP_URL` | the deployment origin, e.g. `https://nazbeenfxacademy.vercel.app` |
| `RESEND_API_KEY` | Resend API key |
| `EMAIL_FROM` | verified sender, e.g. `Nazbeen Academy <no-reply@your-domain.com>` |

A wrong or missing `CRON_SECRET` there shows up as `403 FORBIDDEN` in cron-job.org's history.
`onboarding@resend.dev` only delivers to the Resend account owner, so member email needs a
verified domain; Admin → System → Health reports the sandbox sender as `DEGRADED`.

### Manual setup

Create four jobs at <https://console.cron-job.org/jobs> with request method `GET`, the URLs
`<APP_URL>/api/cron/<job>`, the schedules above, timezone `Africa/Lagos`, and an extra request
header `Authorization: Bearer <CRON_SECRET>`.

### Verifying

- **Admin → System → Health → Scheduled jobs** shows each job's cadence, path and last recorded
  run (read from the audit log), plus OK/FAILED/NEVER RUN.
- Run one by hand (PowerShell):

```powershell
curl.exe -H "Authorization: Bearer $env:CRON_SECRET" https://your-domain.com/api/cron/subscriptions
```

- cron-job.org's own execution history shows the HTTP status. A failing job returns 500 so its
  failure notification fires.

Without a scheduler, live reminders still sweep opportunistically when members open live-learning
pages; subscription expiry likewise runs per user on read. The weekly digest only runs when
scheduled.

## 7d. Telegram owner bot (optional)

A private bot for the operator. New contact-form submissions are forwarded to one Telegram chat, and
that same chat can ask the bot for live platform information. Nothing is simulated: without
configuration the feature reports itself off, and Telegram's own error is shown when delivery fails.

- Create a bot with **@BotFather** and copy the token.
- Open the bot in Telegram and press **Start** (a bot cannot message a chat that never started it).
  Find your numeric chat id in `https://api.telegram.org/bot<token>/getUpdates` under
  `message.chat.id`.
- Generate a webhook secret (letters, digits, `_` and `-` only) and add all three to `.env` /
  your deployment environment:

```dotenv
TELEGRAM_BOT_TOKEN="123456789:AA..."
TELEGRAM_SUPERUSER_CHAT_ID="123456789"
TELEGRAM_WEBHOOK_SECRET="<32+ random characters>"
APP_URL="https://your-domain.com"
```

- Register the webhook (idempotent; run again after changing the domain or secret):

```bash
npm run telegram:setup -- --info          # token check + current webhook state
npm run telegram:setup -- --set-webhook   # POST /api/telegram/webhook via setWebhook
npm run telegram:setup -- --test          # send one real message to the owner chat
```

**Commands** (answered only in the configured chat; every number is queried at reply time):

| Command | Answer |
| --- | --- |
| `/status` | Database health, process uptime, users, latest signup, unpublished work queues |
| `/stats` | 30-day signups, lessons completed, quiz attempts, journal trades, study time, revenue, active subscriptions |
| `/messages` | Newest unanswered contact messages (subject, sender name, age) and the inbox link |
| `/activity` | Latest security events and the security page link |
| `/help` | Command list and the admin link |

Replies contain aggregates and links only — no member emails, message bodies, tokens or secrets.

**Security:** the webhook refuses updates with a 503 unless `TELEGRAM_WEBHOOK_SECRET` is set, and
verifies Telegram's `X-Telegram-Bot-Api-Secret-Token` header in constant time (401 on mismatch, 503
while unconfigured). Updates from any chat other than `TELEGRAM_SUPERUSER_CHAT_ID` are ignored, and
commands are limited to 30 per 10 minutes per chat. Test messages are limited to one per admin per
minute and audited (`telegram.test_sent`).

**Verifying:** Admin → System → Health shows the Telegram component (configured / missing secret) and
a **Send test message** button that reports Telegram's actual answer.

## 8. Tests

```bash
npm run test                 # unit tests (no DB required)
npm run test:e2e             # E2E: public pages + protected-route guards (no DB required)
# with a running PostgreSQL + seed/admin created:
#   PowerShell:  $env:E2E_WITH_DB="1"; npm run test:e2e
#   bash:        E2E_WITH_DB=1 npm run test:e2e
```

The DB suites cover registration (incl. duplicate/uniform-response), login (remember-me
checkbox), sign-out, email verification and password reset via the dev fallback, the student
workspace (profile, goals, notifications, study-session API), and admin student management with
audit logging.

The first Playwright run downloads Chromium automatically. If browser launch fails on a slim
Linux box, run `npx playwright install --with-deps chromium` (needs sudo).

## 9. Production build

```bash
npm run build      # prisma generate + next build (Turbopack)
npm run start      # serve the build
```

Before deploying: run `npm run db:deploy` against the production database, set real secrets
(`AUTH_SECRET`, `DATABASE_URL`, …), put the app behind HTTPS, and remove `AUTH_TRUST_HOST` once
`AUTH_URL` is set to the public URL.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `EnvValidationError` at boot | Follow the printed issue list; compare with `.env.example` |
| `P1001: can't reach database` | PostgreSQL service not running, wrong port, or wrong password in `DATABASE_URL` |
| `P2002` unique violation on seed | Expected behavior — the seed upserts; nothing to fix |
| Playwright browser download fails | `npx playwright install chromium` behind the proxy you use; or run the unit suite only |
| Port 3000 busy | `npm run dev -- -p 3001` |
| Node version too old | Use Node 20.9+ (LTS); `nvm`/`fnm`/`nvs` on Windows make this easy |
| E2E menu/sign-out tests time out in dev | One observed environment quirk: in some sandboxed Chromium builds the Next dev server's client bundle never hydrates (production `next start` hydrates immediately). If you see it on your machine, check the browser console for the real cause; for CI-safe verification run the suite against the production build: `npm run build` then `E2E_PROD=1 npm run test:e2e`. All 34 E2E tests pass in production mode. |
