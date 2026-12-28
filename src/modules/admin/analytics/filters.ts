import "server-only";

export type AnalyticsRangeKey = "today" | "7d" | "30d" | "90d" | "year" | "custom";

export interface AnalyticsRange {
  key: AnalyticsRangeKey;
  label: string;
  from: Date;
  to: Date;
  previousFrom: Date;
  previousTo: Date;
}

export interface ParsedAnalyticsRange {
  range: AnalyticsRange;
  normalized: { range: AnalyticsRangeKey; from?: string; to?: string };
  /** True when a custom range had missing/invalid dates and was safely clamped to 30d. */
  invalidCustomRange: boolean;
}

const DAY_MS = 86_400_000;

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function endOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999));
}

export function parseIsoDate(value: string | undefined): Date | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const date = new Date(Date.UTC(year, month, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) return null;
  return date;
}

function clampRange(from: Date, to: Date): { from: Date; to: Date } {
  const maxDays = 366;
  const fromDay = startOfUtcDay(from);
  const toDay = endOfUtcDay(to);
  if (toDay < fromDay) return { from: startOfUtcDay(toDay), to: endOfUtcDay(fromDay) };
  const days = Math.floor((startOfUtcDay(toDay).getTime() - fromDay.getTime()) / DAY_MS) + 1;
  if (days > maxDays) {
    return { from: fromDay, to: endOfUtcDay(new Date(fromDay.getTime() + (maxDays - 1) * DAY_MS)) };
  }
  return { from: fromDay, to: toDay };
}

export function parseAnalyticsRange(params: {
  range?: string;
  from?: string;
  to?: string;
  now?: Date;
}): ParsedAnalyticsRange {
  const now = params.now ?? new Date();
  const todayStart = startOfUtcDay(now);
  const todayEnd = endOfUtcDay(now);
  const raw = params.range;
  const key: AnalyticsRangeKey =
    raw === "today" || raw === "7d" || raw === "30d" || raw === "90d" || raw === "year" || raw === "custom"
      ? raw
      : "30d";

  let from = new Date(todayStart.getTime() - 29 * DAY_MS);
  let to = todayEnd;
  let label = "Last 30 days";

  if (key === "today") {
    from = todayStart;
    to = todayEnd;
    label = "Today";
  } else if (key === "7d") {
    from = new Date(todayStart.getTime() - 6 * DAY_MS);
    to = todayEnd;
    label = "Last 7 days";
  } else if (key === "30d") {
    from = new Date(todayStart.getTime() - 29 * DAY_MS);
    to = todayEnd;
    label = "Last 30 days";
  } else if (key === "90d") {
    from = new Date(todayStart.getTime() - 89 * DAY_MS);
    to = todayEnd;
    label = "Last 90 days";
  } else if (key === "year") {
    from = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
    to = todayEnd;
    label = "This year";
  } else {
    const parsedFrom = parseIsoDate(params.from);
    const parsedTo = parseIsoDate(params.to);
    if (parsedFrom && parsedTo) {
      const clamped = clampRange(parsedFrom, parsedTo);
      from = clamped.from;
      to = clamped.to;
      label = "Custom range";
    } else {
      // Invalid custom range falls back safely to 30d and is surfaced to the admin.
      from = new Date(todayStart.getTime() - 29 * DAY_MS);
      to = todayEnd;
      label = "Last 30 days";
      return {
        range: buildRange("30d", label, from, to),
        normalized: { range: "30d" },
        invalidCustomRange: true,
      };
    }
  }

  const normalized: ParsedAnalyticsRange["normalized"] = { range: key };
  if (key === "custom") {
    normalized.from = from.toISOString().slice(0, 10);
    normalized.to = to.toISOString().slice(0, 10);
  }
  return { range: buildRange(key, label, from, to), normalized, invalidCustomRange: false };
}

function buildRange(key: AnalyticsRangeKey, label: string, from: Date, to: Date): AnalyticsRange {
  const durationMs = to.getTime() - from.getTime() + 1;
  const previousTo = new Date(from.getTime() - 1);
  const previousFrom = new Date(previousTo.getTime() - durationMs + 1);
  return { key, label, from, to, previousFrom, previousTo };
}

export function rangeQueryString(range: { range: AnalyticsRangeKey; from?: string; to?: string }): string {
  const params = new URLSearchParams();
  params.set("range", range.range);
  if (range.range === "custom") {
    if (range.from) params.set("from", range.from);
    if (range.to) params.set("to", range.to);
  }
  return params.toString();
}

export function formatRangeParam(date: Date): string {
  return date.toISOString().slice(0, 10);
}
