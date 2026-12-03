/**
 * Forex session engine — pure functions, no React, no external date library.
 *
 * Timezone correctness: all arithmetic uses IANA identifiers (Australia/
 * Sydney, Asia/Tokyo, Europe/London, America/New_York) resolved through the
 * platform Intl API. Offsets are DERIVED per instant, so daylight-saving
 * transitions, midnight crossings and weekends are handled by construction —
 * no fixed UTC offsets anywhere.
 *
 * Session hours are REFERENCE conventions in each session's LOCAL time
 * (Sydney 07:00–16:00, Tokyo 09:00–18:00, London 08:00–17:00, New York
 * 08:00–17:00, Monday–Friday local). Real market hours vary around public
 * holidays and broker schedules — every UI must say so.
 */

export interface ForexSession {
  id: "sydney" | "tokyo" | "london" | "new-york";
  name: string;
  city: string;
  /** IANA timezone identifier. */
  timezone: string;
  /** Local wall-clock hours (24h), Monday–Friday in the session's own tz. */
  openHour: number;
  openMinute: number;
  closeHour: number;
  closeMinute: number;
}

export const FOREX_SESSIONS: readonly ForexSession[] = [
  { id: "sydney", name: "Sydney", city: "Australia/Sydney", timezone: "Australia/Sydney", openHour: 7, openMinute: 0, closeHour: 16, closeMinute: 0 },
  { id: "tokyo", name: "Tokyo", city: "Asia/Tokyo", timezone: "Asia/Tokyo", openHour: 9, openMinute: 0, closeHour: 18, closeMinute: 0 },
  { id: "london", name: "London", city: "Europe/London", timezone: "Europe/London", openHour: 8, openMinute: 0, closeHour: 17, closeMinute: 0 },
  { id: "new-york", name: "New York", city: "America/New_York", timezone: "America/New_York", openHour: 8, openMinute: 0, closeHour: 17, closeMinute: 0 },
];

export interface SessionStatus {
  sessionId: string;
  name: string;
  timezone: string;
  /** UTC offset at the relevant instant, minutes (e.g. +60 for BST). */
  utcOffsetMinutes: number;
  /** Offset label like UTC+01:00 (correct at the relevant instant). */
  utcOffsetLabel: string;
  isOpen: boolean;
  /** UTC instants. */
  opensAt: string;
  closesAt: string;
  /** Minutes until the next status change (open→close or close→open). */
  minutesUntilChange: number;
  /** Local wall-clock label of the session's opening time. */
  localOpenLabel: string;
  localCloseLabel: string;
  /** True when the session is on a weekend (Fri close → Mon open, local). */
  weekend: boolean;
}

export interface SessionOverlap {
  sessions: [string, string];
  /** Overlap window as UTC ISO strings; null when the sessions don't overlap. */
  from: string | null;
  to: string | null;
  minutes: number;
}

const MINUTE = 60_000;

/**
 * Wall-clock time in a timezone at an instant, as minutes from midnight.
 * Pure Intl — no offsets hardcoded.
 */
export function getWallClock(timezone: string, date: Date): {
  minutesOfDay: number;
  dayOfWeek: number; // 0=Sun … 6=Sat
  offsetMinutes: number;
  /** Local calendar date as {y,m,d} (1-based month). */
  localDate: { y: number; m: number; d: number };
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const hour = Number(get("hour")) % 24;
  const minute = Number(get("minute"));
  const weekday = get("weekday");
  const dayOfWeek = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday);
  // Offset: wall time minus UTC time at the same instant.
  const y = Number(get("year"));
  const m = Number(get("month"));
  const d = Number(get("day"));
  const asUTC = Date.UTC(y, m - 1, d, hour, minute);
  const offsetMinutes = Math.round((asUTC - date.getTime()) / MINUTE);
  return { minutesOfDay: hour * 60 + minute, dayOfWeek, offsetMinutes, localDate: { y, m, d } };
}

function offsetLabel(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, "0");
  const mm = String(abs % 60).padStart(2, "0");
  return `UTC${sign}${hh}:${mm}`;
}

function addDays(y: number, m: number, d: number, days: number): { y: number; m: number; d: number } {
  const shifted = new Date(Date.UTC(y, m - 1, d + days));
  return { y: shifted.getUTCFullYear(), m: shifted.getUTCMonth() + 1, d: shifted.getUTCDate() };
}

function sameDate(a: { y: number; m: number; d: number }, b: { y: number; m: number; d: number }): boolean {
  return a.y === b.y && a.m === b.m && a.d === b.d;
}

/**
 * Finds the UTC instant whose wall clock in `timezone` is exactly
 * targetDate+hour:minute. Anchored to a concrete LOCAL calendar date, so a
 * session day can never resolve onto a different local day (the bug that put
 * Monday windows onto local Sundays). DST gaps (a wall time that does not
 * exist, e.g. 01:30 on a spring-forward night) resolve to the closest instant
 * on that local date whose wall clock is ≥ the target.
 */
function instantOfWallClock(
  timezone: string,
  targetDate: { y: number; m: number; d: number },
  hour: number,
  minute: number,
): Date | null {
  const targetMinutes = hour * 60 + minute;
  const dayIndexOf = (date: { y: number; m: number; d: number }) =>
    Math.round(Date.UTC(date.y, date.m - 1, date.d) / MINUTE);
  const targetDayIndex = dayIndexOf(targetDate);
  // First approximation: assume the offset probed at local noon of that date.
  const probe = new Date(Date.UTC(targetDate.y, targetDate.m - 1, targetDate.d, 12, 0));
  const { offsetMinutes } = getWallClock(timezone, probe);
  let candidate = new Date(
    Date.UTC(targetDate.y, targetDate.m - 1, targetDate.d, hour, minute) - offsetMinutes * MINUTE,
  );
  // Converge: shift the UTC instant by the wall-clock delta until the wall
  // clock in the timezone is exactly the requested local date + time.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const wall = getWallClock(timezone, candidate);
    if (sameDate(wall.localDate, targetDate) && wall.minutesOfDay === targetMinutes) {
      return candidate;
    }
    const deltaMinutes = (dayIndexOf(wall.localDate) - targetDayIndex) * 1440 + wall.minutesOfDay - targetMinutes;
    if (deltaMinutes === 0) break;
    candidate = new Date(candidate.getTime() - deltaMinutes * MINUTE);
  }
  // DST gap: the wall time does not exist on this local date. Return the
  // first existing instant on that date whose wall clock is ≥ the target —
  // null when the whole date has passed (never happens for 07:00/08:00
  // windows in practice).
  const wall = getWallClock(timezone, candidate);
  if (sameDate(wall.localDate, targetDate) && wall.minutesOfDay >= targetMinutes) {
    return candidate;
  }
  const shifted = new Date(candidate.getTime() + 60 * MINUTE);
  const wallShifted = getWallClock(timezone, shifted);
  if (sameDate(wallShifted.localDate, targetDate) && wallShifted.minutesOfDay >= targetMinutes) {
    return shifted;
  }
  return null;
}

/**
 * Computes one session's status at `now` (a UTC instant). Returns the current
 * window if open, otherwise the NEXT window (skipping weekends). DST shifts
 * are picked up automatically because every window is derived from the wall
 * clock in the session's own timezone.
 */
export function getSessionStatus(session: ForexSession, now: Date): SessionStatus {
  const todayWall = getWallClock(session.timezone, now);
  const isWeekendToday = todayWall.dayOfWeek === 0 || todayWall.dayOfWeek === 6;

  const buildWindow = (dayOffset: number): { open: Date; close: Date; weekend: boolean } | null => {
    // Anchor on the LOCAL calendar date N days from "now" in the session's
    // own timezone — never on UTC day arithmetic.
    const targetDate = addDays(todayWall.localDate.y, todayWall.localDate.m, todayWall.localDate.d, dayOffset);
    const weekday = new Date(Date.UTC(targetDate.y, targetDate.m - 1, targetDate.d)).getUTCDay();
    if (weekday === 0 || weekday === 6) return null; // weekend in the session tz
    const open = instantOfWallClock(session.timezone, targetDate, session.openHour, session.openMinute);
    const close = instantOfWallClock(session.timezone, targetDate, session.closeHour, session.closeMinute);
    if (!open || !close) return null;
    return { open, close, weekend: false };
  };

  // Find the window containing `now`, else the next upcoming one (0..+9 days
  // to always clear a weekend).
  for (let dayOffset = 0; dayOffset <= 9; dayOffset += 1) {
    const window = buildWindow(dayOffset);
    if (!window) continue;
    if (now >= window.open && now < window.close) {
      const offset = getWallClock(session.timezone, now).offsetMinutes;
      return {
        sessionId: session.id,
        name: session.name,
        timezone: session.timezone,
        utcOffsetMinutes: offset,
        utcOffsetLabel: offsetLabel(offset),
        isOpen: true,
        opensAt: window.open.toISOString(),
        closesAt: window.close.toISOString(),
        minutesUntilChange: Math.max(0, Math.round((window.close.getTime() - now.getTime()) / MINUTE)),
        localOpenLabel: `${String(session.openHour).padStart(2, "0")}:${String(session.openMinute).padStart(2, "0")}`,
        localCloseLabel: `${String(session.closeHour).padStart(2, "0")}:${String(session.closeMinute).padStart(2, "0")}`,
        weekend: false,
      };
    }
    if (now < window.open) {
      const offset = getWallClock(session.timezone, now).offsetMinutes;
      return {
        sessionId: session.id,
        name: session.name,
        timezone: session.timezone,
        utcOffsetMinutes: offset,
        utcOffsetLabel: offsetLabel(offset),
        isOpen: false,
        opensAt: window.open.toISOString(),
        closesAt: window.close.toISOString(),
        minutesUntilChange: Math.max(0, Math.round((window.open.getTime() - now.getTime()) / MINUTE)),
        localOpenLabel: `${String(session.openHour).padStart(2, "0")}:${String(session.openMinute).padStart(2, "0")}`,
        localCloseLabel: `${String(session.closeHour).padStart(2, "0")}:${String(session.closeMinute).padStart(2, "0")}`,
        weekend: isWeekendToday,
      };
    }
  }
  // Unreachable in practice (a 10-day search always finds a Mon–Fri window).
  const fallback = new Date(now.getTime() + 10 * 24 * 60 * MINUTE);
  return {
    sessionId: session.id,
    name: session.name,
    timezone: session.timezone,
    utcOffsetMinutes: todayWall.offsetMinutes,
    utcOffsetLabel: offsetLabel(todayWall.offsetMinutes),
    isOpen: false,
    opensAt: fallback.toISOString(),
    closesAt: fallback.toISOString(),
    minutesUntilChange: 10 * 24 * 60,
    localOpenLabel: `${String(session.openHour).padStart(2, "0")}:${String(session.openMinute).padStart(2, "0")}`,
    localCloseLabel: `${String(session.closeHour).padStart(2, "0")}:${String(session.closeMinute).padStart(2, "0")}`,
    weekend: isWeekendToday,
  };
}

export function getAllSessionStatuses(now: Date): SessionStatus[] {
  return FOREX_SESSIONS.map((session) => getSessionStatus(session, now));
}

/**
 * Pairwise overlaps of the currently-relevant session windows (today's or the
 * next windows). Pure UTC-interval intersection.
 */
export function getSessionOverlaps(now: Date): SessionOverlap[] {
  const windows: { session: ForexSession; status: SessionStatus }[] = FOREX_SESSIONS.map((session) => ({
    session,
    status: getSessionStatus(session, now),
  }));
  const overlaps: SessionOverlap[] = [];
  for (let i = 0; i < windows.length; i += 1) {
    for (let j = i + 1; j < windows.length; j += 1) {
      // Bounds guaranteed by the loop conditions (noUncheckedIndexedAccess).
      const a = windows[i]!;
      const b = windows[j]!;
      const from = new Date(Math.max(Date.parse(a.status.opensAt), Date.parse(b.status.opensAt)));
      const to = new Date(Math.min(Date.parse(a.status.closesAt), Date.parse(b.status.closesAt)));
      const minutes = Math.round((to.getTime() - from.getTime()) / MINUTE);
      overlaps.push({
        sessions: [a.session.name, b.session.name],
        from: minutes > 0 ? from.toISOString() : null,
        to: minutes > 0 ? to.toISOString() : null,
        minutes: minutes > 0 ? minutes : 0,
      });
    }
  }
  return overlaps;
}

/** "2d 3h 04m" / "3h 04m" / "45m" — compact countdown formatting. */
export function formatCountdown(minutes: number): string {
  const days = Math.floor(minutes / (24 * 60));
  const hours = Math.floor((minutes % (24 * 60)) / 60);
  const mins = Math.max(0, Math.round(minutes % 60));
  if (days > 0) return `${days}d ${hours}h ${String(mins).padStart(2, "0")}m`;
  if (hours > 0) return `${hours}h ${String(mins).padStart(2, "0")}m`;
  return `${mins}m`;
}

export const SESSION_DISCLAIMER =
  "Reference hours in each session's local time (Mon–Fri). Forex trading hours can vary around public holidays, daylight-saving dates and broker schedules — treat this clock as an educational reference, not a feed of live market status.";
