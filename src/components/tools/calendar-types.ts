/**
 * Client-side types for the economic calendar UI. The UI never talks to the
 * provider directly — only to our server route, which returns these shapes.
 */

export type CalendarImpact = "LOW" | "MEDIUM" | "HIGH";

export interface CalendarEvent {
  id: string;
  title: string;
  country: string;
  currency: string;
  datetime: string;
  impact: CalendarImpact | null;
  previous: number | null;
  forecast: number | null;
  actual: number | null;
  source: string;
  fetchedAt: string;
}

export interface CalendarResponse {
  ok: boolean;
  configured: boolean;
  stale: boolean;
  events: CalendarEvent[];
  source: string;
  fetchedAt: string;
  note?: string;
  terms?: string;
}

export const CALENDAR_TERMS_NOTE_FALLBACK =
  "Economic calendar data is fetched server-side, cached for 60 minutes in line with the provider's usage terms, and shown with its source and fetch time. Times are displayed in the timezone you select.";
