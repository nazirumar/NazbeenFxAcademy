/**
 * Agentic browser scraper for the high-impact EUR/USD calendar.
 *
 *   npm run news:scrape
 *   npm run news:scrape -- --source=forexfactory
 *   NEWS_SCRAPE_PROFILE_DIR=".data/chrome-news-profile" npm run news:scrape
 *
 * Why a real browser: both calendars sit behind Cloudflare, so plain server
 * fetches return HTTP 403. This script drives installed Chrome (channel
 * "chrome"), pins the context to UTC so every wall time converts cleanly, and
 * keeps the profile on disk so Cloudflare clearance persists between runs.
 *
 * What it stores: only higher-impact EUR/USD events, with source and the UTC
 * instant. Re-runs are idempotent (upsert by a stable event key). A sync row is
 * written for every source so the UI can tell "nothing scheduled" apart from
 * "the last scrape failed".
 *
 * Headless Chrome is deliberately not the default: Cloudflare blocks it. The
 * window is moved off-screen instead. Set NEWS_SCRAPE_HEADLESS=true only if the
 * sources start allowing it.
 */
import { config as loadEnv } from "dotenv";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium, type Page } from "playwright";
import { EconomicNewsSource, Prisma, PrismaClient } from "@prisma/client";
import {
  parseForexFactoryRows,
  parseMyfxbookRows,
  type NewsSource,
  type ParsedNewsEvent,
  type RawCalendarRow,
} from "../src/modules/news/parse";

loadEnv({ path: ".env.local" });
loadEnv();

const prisma = new PrismaClient();
const TIME_ZONE = "UTC";
const PROFILE_DIR = process.env.NEWS_SCRAPE_PROFILE_DIR ?? path.join(".data", "chrome-news-profile");
const HEADLESS = process.env.NEWS_SCRAPE_HEADLESS === "true";
const NAV_TIMEOUT_MS = 60_000;
const SETTLE_MS = 4_000;

type SourceArg = "all" | "myfxbook" | "forexfactory";

interface SourceOutcome {
  source: NewsSource;
  status: "OK" | "PARTIAL" | "FAILED";
  found: number;
  saved: number;
  error?: string;
}

function argValue(name: string): string | null {
  const prefix = `--${name}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : null;
}

function resolveSources(): SourceArg {
  const raw = (argValue("source") ?? process.env.NEWS_SCRAPE_SOURCE ?? "all").toLowerCase();
  if (raw === "myfxbook" || raw === "forexfactory" || raw === "all") return raw;
  throw new Error(`Unknown --source=${raw}. Use all, myfxbook or forexfactory.`);
}

async function dismissMyfxbookConsent(page: Page): Promise<void> {
  const button = page.getByRole("button", { name: /Continue to Myfxbook/i }).first();
  if (await button.isVisible().catch(() => false)) {
    await button.click({ timeout: 5_000 }).catch(() => undefined);
    await page.waitForTimeout(1_000);
  }
}

/**
 * Read the calendar timezone the source actually rendered in. ForexFactory
 * prints it as "Calendar Time Zone: Africa/Casablanca (GMT +1)"; the site also
 * stores the zone in a cookie and may ignore the browser's emulated zone, so
 * trusting a pinned value would shift every event by the wrong offset.
 */
async function detectTimeZone(page: Page, fallback: string): Promise<string> {
  // Use textContent, not innerText: ForexFactory keeps the timezone label inside
  // a hidden settings node, which innerText omits.
  const text = (await page.evaluate("document.body ? document.body.textContent : ''")) as string;
  const iana = /Calendar Time Zone:\s*([A-Za-z_]+(?:\/[A-Za-z0-9_]+)+)/i.exec(text)?.[1];
  if (iana) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: iana }).format(new Date());
      return iana;
    } catch {
      // Not a valid IANA name — fall through.
    }
  }
  if (/Calendar Time Zone:\s*UTC\b/i.test(text)) return "UTC";
  const offsetText = /Calendar Time Zone:.*?\(GMT\s*([+-]\d{1,2})(?::(\d{2}))?\)/i.exec(text);
  if (offsetText) {
    const [, offset = "", offsetMinutes] = offsetText;
    const sign = offset.startsWith("-") ? -1 : 1;
    const hours = Math.abs(Number(offset));
    const minutes = Number(offsetMinutes ?? "0");
    // Fixed-offset zones have an Etc/GMT name only for whole hours; use a
    // validated fallback instead of guessing a DST region.
    const zone = `Etc/GMT${sign > 0 ? "-" : "+"}${hours}`;
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: zone }).format(new Date());
      if (minutes === 0) return zone;
    } catch {
      // Ignore and use the caller's fallback.
    }
  }
  return fallback;
}

async function waitForCloudflare(page: Page, label: string): Promise<void> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const title = await page.title();
    if (!/just a moment|attention required/i.test(title)) return;
    await page.waitForTimeout(2_000);
  }
  throw new Error(
    `${label} is still behind a Cloudflare challenge. Run the scraper headed with a warmed Chrome profile (the default) and try again.`,
  );
}

async function assertNotBlocked(page: Page, label: string): Promise<void> {
  const title = await page.title();
  if (/just a moment|attention required|access denied/i.test(title)) {
    await waitForCloudflare(page, label);
    return;
  }
  const body = (await page.locator("body").innerText().catch(() => "")).slice(0, 2_000);
  if (/performing security verification|verify you are human/i.test(body)) {
    throw new Error(`${label} returned a security checkpoint. Re-run the scraper headed and try again.`);
  }
}

async function gotoWithRetry(page: Page, url: string, label: string): Promise<void> {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: NAV_TIMEOUT_MS });
      await page.waitForTimeout(SETTLE_MS);
      await assertNotBlocked(page, label);
      return;
    } catch (error) {
      lastError = error;
      if (attempt < 2) await page.waitForTimeout(8_000);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`${label} could not be loaded.`);
}

async function scrapeMyfxbook(page: Page): Promise<ParsedNewsEvent[]> {
  await gotoWithRetry(page, "https://www.myfxbook.com/forex-economic-calendar", "MyFXBook");
  await dismissMyfxbookConsent(page);
  await page.waitForSelector("#economicCalendarTable", { timeout: 30_000 }).catch(() => undefined);
  await page.waitForTimeout(SETTLE_MS);

  const collected: RawCalendarRow[] = [];
  const views = ["This Week", "Next Week"];
  for (const view of views) {
    const control = page.getByRole("button", { name: view, exact: true }).first();
    if (await control.isVisible().catch(() => false)) {
      await control.click({ timeout: 10_000 }).catch(() => undefined);
      await page.waitForTimeout(3_000);
    }
    await scrollThroughCalendar(page, "#economicCalendarTable");
    const rows = (await page.evaluate(String.raw`(() => {
      const table = document.querySelector("#economicCalendarTable");
      if (!table) return [];
      const output = [];
      let dateLabel = null;
      for (const row of Array.from(table.querySelectorAll("tr"))) {
        const className = row.className || "";
        const cells = Array.from(row.querySelectorAll("td"));
        const text = (cell) => (cell && cell.textContent ? cell.textContent : "").replace(/\s+/g, " ").trim();
        if (className.includes("economicCalendarDateRow")) {
          dateLabel = text(cells[0]);
          continue;
        }
        if (!className.includes("economicCalendarRow")) continue;
        const dateTime = text(cells[0]);
        const currency = text(cells[3]);
        const title = text(cells[4]);
        const impact = text(cells[5]);
        if (!dateTime || !title) continue;
        // Each row carries the absolute instant as epoch milliseconds; this is
        // independent of the display timezone chosen in the page's selector.
        const clock = row.querySelector('span[name="calendarLeft"]');
        const rawEpoch = clock ? clock.getAttribute("time") : null;
        const epochMs = rawEpoch && /^\\d{10,}$/.test(rawEpoch) ? Number(rawEpoch) : null;
        output.push({
          dateLabel,
          dateTime,
          epochMs,
          currency,
          title,
          impact,
          previous: text(cells[6]),
          forecast: text(cells[7]),
          actual: text(cells[8]),
        });
      }
      return output;
    })()`)) as RawCalendarRow[];
    if (process.env.NEWS_SCRAPE_DEBUG === "true") {
      const interesting = rows.filter(
        (row) => /^(EUR|USD)$/.test(row.currency ?? "") && /high/i.test(row.impact ?? ""),
      );
      console.log(`[news:scrape][debug] myfxbook view=${view} raw=${rows.length}`, JSON.stringify(interesting.slice(0, 40)));
    }
    collected.push(...rows);
  }

  return parseMyfxbookRows(collected, { timeZone: TIME_ZONE, now: new Date() });
}

/**
 * ForexFactory virtualises the calendar: rows above and below the viewport are
 * removed from the DOM. Extracting once after scrolling therefore loses most of
 * the week, so extract on every scroll step and merge by a stable row key.
 */
const FF_ROW_EXPRESSION = String.raw`(() => {
  const table = document.querySelector(".calendar__table");
  if (!table) return [];
  const output = [];
  let dateLabel = null;
  let currentTime = "";
  let currentCurrency = "";
  let currentImpact = "";
  for (const row of Array.from(table.querySelectorAll("tr.calendar__row"))) {
    const className = row.className || "";
    const text = (selector) => {
      const element = row.querySelector(selector);
      return (element && element.textContent ? element.textContent : "").replace(/\s+/g, " ").trim();
    };
    if (className.includes("calendar__row--day-breaker")) {
      dateLabel = (row.textContent || "").replace(/\s+/g, " ").trim();
      continue;
    }
    const title = text(".calendar__event-title");
    if (!title) continue;
    const time = text(".calendar__time");
    const currency = text(".calendar__currency");
    const impactIcon = row.querySelector(".calendar__impact .icon");
    const impact = impactIcon
      ? impactIcon.getAttribute("title") || impactIcon.getAttribute("class") || ""
      : "";
    // Continuation rows (e.g. FOMC Statement) omit time/currency/impact and
    // inherit them from the primary row above.
    if (time) currentTime = time;
    if (currency) currentCurrency = currency;
    if (impact) currentImpact = impact;
    output.push({
      dateLabel,
      time: currentTime,
      currency: currentCurrency,
      title,
      impact: currentImpact,
      previous: text(".calendar__previous"),
      forecast: text(".calendar__forecast"),
      actual: text(".calendar__actual"),
    });
  }
  return output;
})()`;

async function extractForexFactoryRows(page: Page): Promise<RawCalendarRow[]> {
  const merged = new Map<string, RawCalendarRow>();
  const extract = async (): Promise<number> => {
    const rows = (await page.evaluate(FF_ROW_EXPRESSION)) as RawCalendarRow[];
    for (const row of rows) {
      const key = `${row.dateLabel}|${row.time}|${row.currency}|${row.title}|${row.impact}`;
      if (!merged.has(key)) merged.set(key, row);
    }
    return rows.length;
  };

  await extract();
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const before = (await page.evaluate("window.scrollY")) as number;
    await page.mouse.wheel(0, 1400);
    await page.waitForTimeout(450);
    await extract();
    const after = (await page.evaluate("window.scrollY")) as number;
    const atBottom = (await page.evaluate(
      "window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 120",
    )) as boolean;
    if (atBottom && after === before) break;
  }
  await page.evaluate("window.scrollTo(0, 0)");
  await page.waitForTimeout(500);
  // One last pass at the top so early-day rows (which were virtualised away) are
  // captured with the final merge.
  await extract();
  return [...merged.values()];
}

/** MyFXBook keeps the whole table in the DOM; scrolling just settles lazy rows. */
async function scrollThroughCalendar(page: Page, selector: string): Promise<void> {
  const heightExpression = `(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    return element ? element.getBoundingClientRect().height : 0;
  })()`;
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const previous = (await page.evaluate(heightExpression)) as number;
    await page.mouse.wheel(0, 2400);
    await page.waitForTimeout(700);
    const next = (await page.evaluate(heightExpression)) as number;
    if (next <= previous) {
      // One extra settle pass: rows can arrive just after the last height check.
      await page.waitForTimeout(1_200);
      const settled = (await page.evaluate(heightExpression)) as number;
      if (settled <= next) break;
    }
  }
  await page.evaluate("window.scrollTo(0, 0)");
}

const WEEK_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * ForexFactory renders the calendar in a visitor-chosen zone that defaults to
 * the server's guess for the visitor's location, not the browser's emulated
 * zone. Switch it to UTC once per run so every printed wall time maps directly
 * to UTC, independent of the machine's tzdata.
 */
async function setForexFactoryTimezoneUtc(page: Page): Promise<void> {
  await gotoWithRetry(page, "https://www.forexfactory.com/timezone", "ForexFactory timezone");
  const submitted = (await page.evaluate(String.raw`(() => {
    const forms = Array.from(document.querySelectorAll('form[action$="/timezone"]'));
    for (const form of forms) {
      const input = form.querySelector('input[name="timezone"]');
      if (!input) continue;
      input.value = "UTC";
      form.submit();
      return true;
    }
    return false;
  })()`)) as boolean;
  if (!submitted) throw new Error("ForexFactory timezone form could not be found.");
  await page.waitForTimeout(3_000);
}

/** ForexFactory week permalinks use the Sunday that starts the week, e.g. "dec6.2026". */
function forexFactoryWeekParam(now: Date, weeksAhead: number): string {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - start.getUTCDay() + weeksAhead * 7);
  return `${WEEK_MONTHS[start.getUTCMonth()]}${start.getUTCDate()}.${start.getUTCFullYear()}`;
}

async function scrapeForexFactory(page: Page): Promise<ParsedNewsEvent[]> {
  const collected: RawCalendarRow[] = [];
  const now = new Date();
  let timeZone = TIME_ZONE;
  await setForexFactoryTimezoneUtc(page);
  // Explicit dates avoid ForexFactory resolving relative "next" against a stale
  // week stored in a fresh browser profile.
  for (const weeksAhead of [0, 1, 2]) {
    const week = forexFactoryWeekParam(now, weeksAhead);
    await gotoWithRetry(page, `https://www.forexfactory.com/calendar?week=${week}`, "ForexFactory");
    await page.waitForSelector(".calendar__table", { timeout: 30_000 }).catch(() => undefined);
    await page.waitForTimeout(SETTLE_MS);
    timeZone = await detectTimeZone(page, timeZone);
    if (process.env.NEWS_SCRAPE_DEBUG === "true") console.log(`[news:scrape][debug] forexfactory week=${week} timeZone=${timeZone}`);

    const rows = await extractForexFactoryRows(page);
    if (process.env.NEWS_SCRAPE_DEBUG === "true") {
      const interesting = rows.filter(
        (row) => /^(EUR|USD)$/.test(row.currency ?? "") || /FOMC|CPI|Federal Funds|PPI/.test(row.title ?? ""),
      );
      console.log(`[news:scrape][debug] forexfactory week=${week} raw=${rows.length}`, JSON.stringify(interesting));
    }
    collected.push(...rows);
  }

  return parseForexFactoryRows(collected, { timeZone, now });
}

/**
 * Upserts run in small transactions rather than one query per event. Against
 * the remote Neon pooler, dozens of separate acquisitions intermittently time
 * out ("Timed out fetching a new connection"), which would make an unattended
 * daily run unreliable. One connection per chunk plus a retry handles that.
 */
const PERSIST_CHUNK = 15;
const PERSIST_ATTEMPTS = 3;
const RETRY_DELAY_MS = 1_500;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function eventUpsert(tx: Prisma.TransactionClient, event: ParsedNewsEvent, source: NewsSource, seenAt: Date) {
  return tx.economicNewsEvent.upsert({
    where: { externalKey: event.externalKey },
    create: {
      source: source as EconomicNewsSource,
      externalKey: event.externalKey,
      title: event.title,
      currency: event.currency,
      impact: "HIGH",
      eventAt: new Date(event.eventAt),
      sourceTimezone: event.sourceTimezone,
      previous: event.previous,
      forecast: event.forecast,
      actual: event.actual,
      sourceUrl: event.sourceUrl,
      firstSeenAt: seenAt,
      lastSeenAt: seenAt,
    },
    update: {
      title: event.title,
      currency: event.currency,
      eventAt: new Date(event.eventAt),
      sourceTimezone: event.sourceTimezone,
      previous: event.previous,
      forecast: event.forecast,
      actual: event.actual,
      sourceUrl: event.sourceUrl,
      lastSeenAt: seenAt,
    },
  });
}

async function persist(source: NewsSource, events: ParsedNewsEvent[], startedAt: Date): Promise<SourceOutcome> {
  for (let attempt = 1; attempt <= PERSIST_ATTEMPTS; attempt += 1) {
    try {
      const seenAt = new Date();
      for (let index = 0; index < events.length; index += PERSIST_CHUNK) {
        const chunk = events.slice(index, index + PERSIST_CHUNK);
        await prisma.$transaction(
          async (tx) => {
            for (const event of chunk) await eventUpsert(tx, event, source, seenAt);
          },
          { maxWait: 20_000, timeout: 45_000 },
        );
      }

      await prisma.economicNewsEvent.deleteMany({
        where: { source: source as EconomicNewsSource, eventAt: { lt: new Date(Date.now() - 30 * 24 * 60 * 60_000) } },
      });
      await prisma.economicNewsSync.create({
        data: {
          source: source as EconomicNewsSource,
          status: "OK",
          startedAt,
          finishedAt: new Date(),
          eventsFound: events.length,
          eventsSaved: events.length,
        },
      });
      return { source, status: "OK", found: events.length, saved: events.length };
    } catch (error) {
      if (attempt < PERSIST_ATTEMPTS) {
        await sleep(RETRY_DELAY_MS * attempt);
        continue;
      }
      const message = error instanceof Error ? error.message.slice(0, 800) : "Unknown persistence error";
      await prisma.economicNewsSync
        .create({
          data: {
            source: source as EconomicNewsSource,
            status: "FAILED",
            startedAt,
            finishedAt: new Date(),
            eventsFound: events.length,
            eventsSaved: 0,
            error: message,
          },
        })
        .catch(() => undefined);
      return { source, status: "FAILED", found: events.length, saved: 0, error: message };
    }
  }
  // Unreachable: the loop either returns OK or the final FAILED outcome.
  return { source, status: "FAILED", found: events.length, saved: 0, error: "No persistence attempt ran." };
}

async function main(): Promise<void> {
  const requested = resolveSources();
  const runMyfxbook = requested === "all" || requested === "myfxbook";
  const runForexFactory = requested === "all" || requested === "forexfactory";

  await mkdir(PROFILE_DIR, { recursive: true });
  console.log(`[news:scrape] profile=${PROFILE_DIR} headless=${HEADLESS} source=${requested}`);

  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    channel: "chrome",
    headless: HEADLESS,
    timezoneId: TIME_ZONE,
    locale: "en-US",
    viewport: { width: 1280, height: 900 },
    args: ["--disable-blink-features=AutomationControlled", "--window-position=-32000,-32000", "--window-size=1280,900"],
  });

  const page = await context.newPage();
  const outcomes: SourceOutcome[] = [];

  try {
    if (runMyfxbook) {
      const startedAt = new Date();
      try {
        const events = await scrapeMyfxbook(page);
        outcomes.push(await persist("MYFXBOOK", events, startedAt));
      } catch (error) {
        const message = error instanceof Error ? error.message.slice(0, 300) : "Unknown scrape error";
        await prisma.economicNewsSync
          .create({
            data: {
              source: EconomicNewsSource.MYFXBOOK,
              status: "FAILED",
              startedAt,
              finishedAt: new Date(),
              eventsFound: 0,
              eventsSaved: 0,
              error: message,
            },
          })
          .catch(() => undefined);
        outcomes.push({ source: "MYFXBOOK", status: "FAILED", found: 0, saved: 0, error: message });
      }
    }

    if (runForexFactory) {
      const startedAt = new Date();
      try {
        const events = await scrapeForexFactory(page);
        outcomes.push(await persist("FOREXFACTORY", events, startedAt));
      } catch (error) {
        const message = error instanceof Error ? error.message.slice(0, 300) : "Unknown scrape error";
        await prisma.economicNewsSync
          .create({
            data: {
              source: EconomicNewsSource.FOREXFACTORY,
              status: "FAILED",
              startedAt,
              finishedAt: new Date(),
              eventsFound: 0,
              eventsSaved: 0,
              error: message,
            },
          })
          .catch(() => undefined);
        outcomes.push({ source: "FOREXFACTORY", status: "FAILED", found: 0, saved: 0, error: message });
      }
    }
  } finally {
    await context.close().catch(() => undefined);
    await prisma.$disconnect();
  }

  for (const outcome of outcomes) {
    console.log(
      `[news:scrape] ${outcome.source} status=${outcome.status} found=${outcome.found} saved=${outcome.saved}${
        outcome.error ? ` error=${outcome.error}` : ""
      }`,
    );
  }

  if (outcomes.length === 0 || outcomes.every((outcome) => outcome.status === "FAILED")) {
    process.exitCode = 1;
  }
}

void main().catch(async (error: unknown) => {
  console.error(`[news:scrape] fatal: ${error instanceof Error ? error.message : String(error)}`);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
