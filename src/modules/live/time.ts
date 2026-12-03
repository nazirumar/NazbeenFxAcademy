/**
 * Live session time utilities (Phase 11) — pure functions, unit-tested.
 *
 * All stored timestamps are UTC (Prisma DateTime). Display formats use the
 * session's IANA timezone; the ICS generator emits RFC 5545-compliant UTC
 * values. Timezone identifiers are validated against Intl to prevent
 * manipulation via crafted strings.
 */

export function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

export function formatInZone(date: Date, timezone: string, locale = "en"): string {
  if (!isValidTimezone(timezone)) return date.toISOString();
  return new Intl.DateTimeFormat(locale, {
    timeZone: timezone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/** "2026-06-03" in the session's zone — used for calendar bucketing. */
export function dateKeyInZone(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  return parts;
}

function pad(value: number, width = 2): string {
  return String(value).padStart(width, "0");
}

function icsStamp(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

function escapeIcsText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/**
 * Builds a valid, minimal RFC 5545 VEVENT. LOCATION never contains the
 * meeting URL — only the provider name and the platform join note.
 */
export function buildSessionIcs(input: {
  uid: string;
  title: string;
  description: string;
  startsAt: Date;
  endsAt: Date;
  providerName?: string | null;
  detailsUrl: string;
  status: "CONFIRMED" | "CANCELLED" | "TENTATIVE";
}): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Nazbeen Academy//Live Learning//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${escapeIcsText(input.uid)}@nazbeen-academy`,
    `DTSTAMP:${icsStamp(new Date())}`,
    `DTSTART:${icsStamp(input.startsAt)}`,
    `DTEND:${icsStamp(input.endsAt)}`,
    `SUMMARY:${escapeIcsText(input.title)}`,
    `DESCRIPTION:${escapeIcsText(input.description)}`,
    `LOCATION:${escapeIcsText(input.providerName ? `${input.providerName} — join via the academy session page` : "Join via the academy session page")}`,
    `URL:${input.detailsUrl}`,
    `STATUS:${input.status}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  // RFC 5545: lines longer than 75 octets must be folded.
  return lines
    .map((line) => {
      if (line.length <= 75) return line;
      const chunks: string[] = [];
      let rest = line;
      chunks.push(rest.slice(0, 75));
      rest = rest.slice(75);
      while (rest.length > 0) {
        chunks.push(` ${rest.slice(0, 74)}`);
        rest = rest.slice(74);
      }
      return chunks.join("\r\n");
    })
    .join("\r\n") + "\r\n";
}
