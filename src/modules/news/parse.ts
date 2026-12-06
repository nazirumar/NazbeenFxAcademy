/**
 * Pure normalisation for the browser-scraped economic calendars.
 *
 * The scraper only extracts raw text from the DOM (date labels, wall times,
 * currency, impact and values). This module turns that text into absolute UTC
 * instants using the IANA zone the source page rendered in — never a fixed
 * offset — and keeps only higher-impact EUR/USD events. External text is
 * sanitised and missing values stay missing; nothing is invented.
 */

export type NewsSource = "MYFXBOOK" | "FOREXFACTORY";
export type NewsImpact = "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";

export const NEWS_SOURCE_URL: Record<NewsSource, string> = {
  MYFXBOOK: "https://www.myfxbook.com/forex-economic-calendar",
  FOREXFACTORY: "https://www.forexfactory.com/calendar",
};

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

export interface RawCalendarRow {
  /** Day header as printed by the source, e.g. "Monday, Dec 07, 2026" or "Mon Dec 7". */
  dateLabel?: string | null;
  /** Wall-clock date/time, e.g. "Dec 07, 11:00" (MyFXBook). */
  dateTime?: string | null;
  /** Wall-clock time, e.g. "2:30pm" (ForexFactory). */
  time?: string | null;
  /** Absolute instant in epoch milliseconds, when the source exposes one. */
  epochMs?: number | null;
  currency?: string | null;
  title?: string | null;
  impact?: string | null;
  previous?: string | null;
  forecast?: string | null;
  actual?: string | null;
}

export interface ParsedNewsEvent {
  source: NewsSource;
  externalKey: string;
  title: string;
  currency: "EUR" | "USD";
  impact: "HIGH";
  eventAt: string;
  sourceTimezone: string;
  previous: string | null;
  forecast: string | null;
  actual: string | null;
  sourceUrl: string;
}

export function sanitizeText(raw: unknown, maxLength = 160): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[<>[\]{}\\]/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

/** Calendar values are display strings ("0.2%", "92K", "€15.6B"); keep them as text. */
export function sanitizeValue(raw: unknown, maxLength = 40): string | null {
  const text = sanitizeText(raw, maxLength);
  if (!text || text === "-" || text === "—" || text === "N/A") return null;
  return text;
}

export function normalizeImpact(raw: unknown): NewsImpact {
  const value = sanitizeText(raw, 60).toLowerCase();
  if (!value) return "UNKNOWN";
  if (value.includes("high") || value.includes("impact-red")) return "HIGH";
  if (value.includes("medium") || value.includes("med") || value.includes("orange")) return "MEDIUM";
  if (value.includes("low") || value.includes("yellow")) return "LOW";
  return "UNKNOWN";
}

export function normalizeCurrency(raw: unknown): string {
  return sanitizeText(raw, 8).toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);
}

/** Offset in milliseconds of `timeZone` at the given UTC instant. */
function timeZoneOffsetMs(utcMs: number, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(new Date(utcMs)).map((part) => [part.type, part.value]),
  );
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour) % 24,
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - utcMs;
}

/**
 * Convert a wall-clock time in `timeZone` to an absolute UTC instant.
 * DST-safe: the offset is resolved at the candidate instant, then refined once
 * so transitions are handled without hard-coded offsets.
 */
export function zonedTimeToUtc(
  parts: { year: number; month: number; day: number; hour: number; minute: number },
  timeZone: string,
): Date {
  const wallAsUtc = Date.UTC(parts.year, parts.month, parts.day, parts.hour, parts.minute);
  const firstOffset = timeZoneOffsetMs(wallAsUtc, timeZone);
  const candidate = wallAsUtc - firstOffset;
  const refinedOffset = timeZoneOffsetMs(candidate, timeZone);
  return new Date(wallAsUtc - refinedOffset);
}

function inferYear(month: number, day: number, now: Date): number {
  const baseYear = now.getUTCFullYear();
  let best = baseYear;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const year of [baseYear - 1, baseYear, baseYear + 1]) {
    const candidate = Date.UTC(year, month, day);
    const distance = Math.abs(candidate - now.getTime());
    if (distance < bestDistance) {
      bestDistance = distance;
      best = year;
    }
  }
  return best;
}

function yearFromLabel(label: string | null | undefined): number | null {
  const match = /(\d{4})/.exec(label ?? "");
  return match ? Number(match[1]) : null;
}

function parseWallClock(
  monthText: string,
  dayText: string,
  hourText: string,
  minuteText: string,
  meridiem: string | null,
  year: number,
  timeZone: string,
  now: Date,
): Date | null {
  const month = MONTHS[monthText.toLowerCase().slice(0, 3)];
  const day = Number(dayText);
  let hour = Number(hourText);
  const minute = Number(minuteText);
  if (month === undefined || !Number.isFinite(day) || day < 1 || day > 31) return null;
  if (!Number.isFinite(hour) || !Number.isFinite(minute) || minute < 0 || minute > 59) return null;
  if (meridiem) {
    const pm = meridiem.toLowerCase() === "pm";
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (pm ? 12 : 0);
  }
  if (hour < 0 || hour > 23) return null;
  const resolvedYear = year || inferYear(month, day, now);
  const utc = zonedTimeToUtc({ year: resolvedYear, month, day, hour, minute }, timeZone);
  // Guard against impossible dates such as Feb 30 silently rolling over.
  const check = new Intl.DateTimeFormat("en-US", { timeZone, month: "2-digit", day: "2-digit" }).format(utc);
  if (check !== `${String(month + 1).padStart(2, "0")}/${String(day).padStart(2, "0")}`) return null;
  return utc;
}

export function parseMyfxbookRows(
  rows: RawCalendarRow[],
  ctx: { timeZone: string; now: Date },
): ParsedNewsEvent[] {
  const events: ParsedNewsEvent[] = [];
  let labelYear: number | null = null;
  for (const row of rows) {
    if (row.dateLabel) {
      labelYear = yearFromLabel(row.dateLabel);
    }
    // MyFXBook exposes an epoch-ms attribute on each row: prefer it, since it is
    // independent of whichever timezone the page happens to render in.
    const absolute = absoluteInstant(row.epochMs);
    let eventAt = absolute;
    if (!eventAt) {
      const dateTime = sanitizeText(row.dateTime, 40);
      if (!dateTime) continue;
      const match = /^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{1,2}):(\d{2})/.exec(dateTime);
      if (!match) continue;
      const [, monthText = "", dayText = "", hourText = "", minuteText = ""] = match;
      const year = labelYear ?? inferYear(MONTHS[monthText.toLowerCase().slice(0, 3)] ?? 0, Number(dayText), ctx.now);
      eventAt = parseWallClock(monthText, dayText, hourText, minuteText, null, year, ctx.timeZone, ctx.now);
    }
    if (!eventAt) continue;

    const event = buildEvent({
      source: "MYFXBOOK",
      title: row.title,
      currency: row.currency,
      impact: row.impact,
      eventAt,
      sourceTimezone: absolute ? "UTC" : ctx.timeZone,
      previous: row.previous,
      forecast: row.forecast,
      actual: row.actual,
    });
    if (event) events.push(event);
  }
  return dedupe(events);
}

export function parseForexFactoryRows(
  rows: RawCalendarRow[],
  ctx: { timeZone: string; now: Date },
): ParsedNewsEvent[] {
  const events: ParsedNewsEvent[] = [];
  for (const row of rows) {
    const absolute = absoluteInstant(row.epochMs);
    let eventAt = absolute;
    const zone = absolute ? "UTC" : ctx.timeZone;
    if (!eventAt) {
      const time = sanitizeText(row.time, 20);
      const label = sanitizeText(row.dateLabel, 40);
      if (!time || !label) continue;
      const dateMatch = /(?:^|\s)([A-Za-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s+(\d{4}))?/.exec(label);
      const timeMatch = /^(\d{1,2}):(\d{2})\s*(am|pm)?$/.exec(time);
      if (!dateMatch || !timeMatch) continue;
      const [, monthText = "", dayText = "", yearText] = dateMatch;
      const [, hourText = "", minuteText = "", meridiem] = timeMatch;
      const explicitYear = yearText ? Number(yearText) : null;
      eventAt = parseWallClock(
        monthText,
        dayText,
        hourText,
        minuteText,
        meridiem ?? null,
        explicitYear ?? inferYear(MONTHS[monthText.toLowerCase().slice(0, 3)] ?? 0, Number(dayText), ctx.now),
        ctx.timeZone,
        ctx.now,
      );
    }
    if (!eventAt) continue;

    const event = buildEvent({
      source: "FOREXFACTORY",
      title: row.title,
      currency: row.currency,
      impact: row.impact,
      eventAt,
      sourceTimezone: zone,
      previous: row.previous,
      forecast: row.forecast,
      actual: row.actual,
    });
    if (event) events.push(event);
  }
  return dedupe(events);
}

/** Validate an epoch-ms value and reject obviously bogus ones. */
function absoluteInstant(epochMs: number | null | undefined): Date | null {
  if (typeof epochMs !== "number" || !Number.isFinite(epochMs)) return null;
  // The calendars only cover the recent past and near future; anything outside
  // 2000-2100 is a parsing artifact, not a real event.
  if (epochMs < Date.UTC(2000, 0, 1) || epochMs > Date.UTC(2100, 0, 1)) return null;
  return new Date(epochMs);
}

function buildEvent(input: {
  source: NewsSource;
  title: unknown;
  currency: unknown;
  impact: unknown;
  eventAt: Date;
  sourceTimezone: string;
  previous: unknown;
  forecast: unknown;
  actual: unknown;
}): ParsedNewsEvent | null {
  const title = sanitizeText(input.title, 160);
  const currency = normalizeCurrency(input.currency);
  if (!title) return null;
  if (currency !== "EUR" && currency !== "USD") return null;
  if (normalizeImpact(input.impact) !== "HIGH") return null;
  const eventAt = input.eventAt.toISOString();
  return {
    source: input.source,
    externalKey: buildExternalKey(input.source, currency, title, eventAt),
    title,
    currency,
    impact: "HIGH",
    eventAt,
    sourceTimezone: input.sourceTimezone,
    previous: sanitizeValue(input.previous),
    forecast: sanitizeValue(input.forecast),
    actual: sanitizeValue(input.actual),
    sourceUrl: NEWS_SOURCE_URL[input.source],
  };
}

export function buildExternalKey(source: NewsSource, currency: string, title: string, eventAt: string): string {
  // Small stable non-crypto hash is enough for a dedupe key; collision handling
  // is not security-sensitive. Kept deterministic for idempotent upserts.
  const input = `${source}|${currency}|${title.toLowerCase()}|${eventAt}`;
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `news_${(hash >>> 0).toString(16).padStart(8, "0")}_${input.length}`;
}

function dedupe(events: ParsedNewsEvent[]): ParsedNewsEvent[] {
  const seen = new Map<string, ParsedNewsEvent>();
  for (const event of events) {
    const existing = seen.get(event.externalKey);
    // Prefer a row that already carries an actual print over a duplicate stub.
    if (!existing || (existing.actual === null && event.actual !== null)) {
      seen.set(event.externalKey, event);
    }
  }
  return [...seen.values()].sort((a, b) => Date.parse(a.eventAt) - Date.parse(b.eventAt));
}

/** True when the last successful observation is older than `maxAgeMs`. */
export function isStale(lastSeenAt: string | Date | null | undefined, now = new Date(), maxAgeMs = 24 * 60 * 60_000): boolean {
  if (!lastSeenAt) return true;
  const value = typeof lastSeenAt === "string" ? Date.parse(lastSeenAt) : lastSeenAt.getTime();
  if (!Number.isFinite(value)) return true;
  return now.getTime() - value > maxAgeMs;
}
