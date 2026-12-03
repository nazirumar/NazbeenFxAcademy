import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright E2E configuration.
 *
 * - Public/guard suites run against a plain dev server (no DB required).
 * - Full flows (register/login/admin) need PostgreSQL: run with
 *   E2E_WITH_DB=1 and a reachable DATABASE_URL.
 *
 *   E2E_WITH_DB=1 npm run test:e2e
 *   E2E_WITH_DB=1 E2E_PORT=3100 npm run test:e2e
 */

const port = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://127.0.0.1:${port}`;
const withDb = process.env.E2E_WITH_DB === "1";
const prod = process.env.E2E_PROD === "1";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  // One retry for known order/timing-sensitive flows (e.g. the screenshot
  // upload toast under full-suite load). Failures still surface in the
  // report; flaky-vs-real is distinguished in the HTML/JUnit output.
  retries: process.env.CI ? 2 : 1,
  forbidOnly: !!process.env.CI,
  reporter: [["list"], ["html", { open: "never" }]],
  timeout: 60_000,
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile-chrome",
      use: { ...devices["Pixel 7"] },
      testIgnore: /auth-flows|workspace|course-flows/,
    },
  ],
  // E2E_MOCK_AI=1 additionally starts a local OpenAI-compatible mock
  // provider (tests/e2e/mock-ai-provider.mjs) and points the app at it —
  // used to E2E-test the full AI chat flow against a protocol-compatible
  // server without any cloud credentials.
  webServer: [
    {
      // E2E_PROD=1 tests against the production build (run `npm run build`
      // first). By default the dev server is used. Readiness probe is the
      // public /login page: /api/health returns 503 without a database (by
      // design).
      command: prod ? `npx next start -p ${port}` : `npx next dev -p ${port}`,
      url: `${baseURL}/login`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      stdout: "ignore",
      stderr: "pipe",
      // The suite performs many logins/registrations from one IP on purpose —
      // raise those two ceilings for the test server only (see rate-limit.ts).
      env: {
        AUTH_LOGIN_RATE_LIMIT: "1000",
        AUTH_REGISTER_RATE_LIMIT: "1000",
        JOURNAL_UPLOAD_DIR: ".data/journal-uploads",
        // Repeated E2E runs within one hour share the seeded admin user —
        // raise the per-hour budgets for the test server only.
        RATE_LIMIT_JOURNAL_UPLOAD: "500",
        RATE_LIMIT_JOURNAL_TRADE_WRITE: "500",
        RATE_LIMIT_JOURNAL_MUTATE: "500",
        RATE_LIMIT_JOURNAL_IMPORT: "100",
        RATE_LIMIT_JOURNAL_EXPORT: "100",
        RATE_LIMIT_AI_CHAT: "300",
        RATE_LIMIT_AI_GENERATE: "200",
        RATE_LIMIT_AI_MUTATE: "500",
        ...(process.env.E2E_MOCK_AI === "1"
          ? {
              AI_PROVIDER: "local",
              AI_BASE_URL: "http://127.0.0.1:8787/v1",
              AI_MODEL: "mock-model",
              AI_DAILY_REQUEST_LIMIT: "200",
            }
          : {}),
      },
    },
    ...(process.env.E2E_MOCK_AI === "1"
      ? [
          {
            command: "node tests/e2e/mock-ai-provider.mjs",
            port: 8787,
            reuseExistingServer: !process.env.CI,
            timeout: 60_000,
            stdout: "pipe",
            stderr: "pipe",
          } as never,
        ]
      : []),
  ],
});
