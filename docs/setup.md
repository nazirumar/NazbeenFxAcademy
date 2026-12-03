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

## 7b. Email delivery (optional — reset & verification flows)

Password reset and email verification work **without** an email provider using an honest,
dev-only fallback:

- The transport is a no-op that logs "message not delivered" — it never pretends an email was
  sent.
- Outside production (`NODE_ENV` ≠ `production`), the UI surfaces the one-time link as a clearly
  labelled **development fallback** so local flows (and E2E) can complete.
- In production without configuration, responses state that delivery is not configured; links
  are never exposed in the UI or API.

To send real email, configure Resend:

```dotenv
RESEND_API_KEY="re_..."
EMAIL_FROM="Nazbeen Academy <no-reply@your-domain.com>"
```

and plug a Resend-backed `EmailProvider` into `src/lib/email/index.ts` (the interface and all
templates — verification, reset, security alerts — are already in place). Set `AUTH_URL` to the
public origin so links point at the right host.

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
