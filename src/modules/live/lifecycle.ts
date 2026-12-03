/**
 * Live session lifecycle (Phase 11) — pure state machine, unit-tested.
 *
 * Stored status is the durable state; `deriveSessionStatus` computes the
 * EFFECTIVE status from the time window so a published session correctly
 * behaves as live/completed without a cron process:
 *   - within [startsAt - joinWindow, endsAt) → LIVE
 *   - at/after endsAt → COMPLETED
 * Invalid transitions (e.g. COMPLETED → LIVE, CANCELLED accepting
 * registrations) are rejected by canTransition.
 */

import type { LiveSessionStatus } from "@prisma/client";

export const LIVE_STATUSES: LiveSessionStatus[] = ["PUBLISHED", "SCHEDULED", "LIVE"];
export const PUBLIC_STATUSES: LiveSessionStatus[] = ["PUBLISHED", "SCHEDULED", "LIVE", "COMPLETED", "POSTPONED"];

/** Whether registration may open for a session in this stored status. */
export function statusAcceptsRegistration(status: LiveSessionStatus): boolean {
  return status === "PUBLISHED";
}

const TRANSITIONS: Record<LiveSessionStatus, LiveSessionStatus[]> = {
  DRAFT: ["PUBLISHED", "SCHEDULED"],
  PUBLISHED: ["SCHEDULED", "LIVE", "COMPLETED", "CANCELLED", "POSTPONED", "DRAFT"],
  SCHEDULED: ["PUBLISHED", "LIVE", "COMPLETED", "CANCELLED", "POSTPONED", "DRAFT"],
  LIVE: ["COMPLETED", "CANCELLED", "POSTPONED"],
  COMPLETED: [],
  CANCELLED: ["PUBLISHED", "SCHEDULED"],
  POSTPONED: ["PUBLISHED", "SCHEDULED", "CANCELLED"],
};

export function canTransition(from: LiveSessionStatus, to: LiveSessionStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export interface SessionWindow {
  status: LiveSessionStatus;
  startsAt: Date;
  endsAt: Date;
  joinWindowMinutes: number;
}

export interface DerivedSessionState {
  effective: LiveSessionStatus;
  /** Join action is allowed right now (only for effectively-LIVE sessions). */
  joinable: boolean;
  /** Registration may be accepted right now. */
  registrationOpen: boolean;
  /** The session has finished. */
  finished: boolean;
  /** milliseconds until start (negative = started). */
  msUntilStart: number;
  msUntilEnd: number;
}

/**
 * Computes the effective status and action flags for a session at `now`.
 * CANCELLED/POSTPONED/DRAFT/COMPLETED stay as stored (windows ignored).
 */
export function deriveSessionState(session: SessionWindow, now: Date = new Date()): DerivedSessionState {
  const msUntilStart = session.startsAt.getTime() - now.getTime();
  const msUntilEnd = session.endsAt.getTime() - now.getTime();
  const joinOpenAt = session.startsAt.getTime() - session.joinWindowMinutes * 60_000;

  let effective: LiveSessionStatus = session.status;
  if (session.status === "PUBLISHED" || session.status === "SCHEDULED") {
    if (msUntilEnd <= 0) effective = "COMPLETED";
    else if (msUntilStart <= 0 || now.getTime() >= joinOpenAt) effective = "LIVE";
  }

  const joinable =
    effective === "LIVE" && msUntilEnd > 0 && now.getTime() >= joinOpenAt && msUntilStart <= session.joinWindowMinutes * 60_000 + 5 * 60_000;
  const registrationOpen =
    session.status === "PUBLISHED" && msUntilStart > 0;
  const finished = msUntilEnd <= 0 || effective === "COMPLETED";

  return { effective, joinable, registrationOpen, finished, msUntilStart, msUntilEnd };
}

/** The shared check-in code stops working this long after the session ends. */
export const CHECKIN_GRACE_MINUTES = 15;

function joinOpenAt(session: SessionWindow): number {
  return session.startsAt.getTime() - session.joinWindowMinutes * 60_000;
}

/**
 * Check-in is accepted from the join window until endsAt + grace — but never
 * once staff explicitly closed the session (COMPLETED/CANCELLED/POSTPONED).
 */
export function checkinWindow(session: SessionWindow, now: Date = new Date()): boolean {
  if (!["PUBLISHED", "SCHEDULED", "LIVE"].includes(session.status)) return false;
  const openAt = joinOpenAt(session);
  const graceEnd = session.endsAt.getTime() + CHECKIN_GRACE_MINUTES * 60_000;
  return now.getTime() >= openAt && now.getTime() <= graceEnd;
}

/** Reminder kinds and their offsets (minutes before start). */
export const REMINDER_OFFSETS: { kind: "REMINDER_24H" | "REMINDER_1H" | "REMINDER_15M"; minutes: number }[] = [
  { kind: "REMINDER_24H", minutes: 24 * 60 },
  { kind: "REMINDER_1H", minutes: 60 },
  { kind: "REMINDER_15M", minutes: 15 },
];

/** Scheduled reminder times for a session start; past times are excluded. */
export function reminderSchedule(
  startsAt: Date,
  now: Date = new Date(),
): { kind: "REMINDER_24H" | "REMINDER_1H" | "REMINDER_15M"; scheduledFor: Date }[] {
  return REMINDER_OFFSETS.map(({ kind, minutes }) => ({
    kind,
    scheduledFor: new Date(startsAt.getTime() - minutes * 60_000),
  })).filter((item) => item.scheduledFor.getTime() > now.getTime());
}
