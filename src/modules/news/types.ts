/** Shapes shared by the news API, dashboard and client feed. */

export type NewsSourceId = "MYFXBOOK" | "FOREXFACTORY";

export interface NewsFeedEvent {
  id: string;
  source: NewsSourceId;
  title: string;
  currency: "EUR" | "USD";
  impact: "HIGH";
  eventAt: string;
  previous: string | null;
  forecast: string | null;
  actual: string | null;
  sourceUrl: string;
  lastSeenAt: string;
}

export interface NewsFeedSource {
  source: NewsSourceId;
  label: string;
  lastSeenAt: string | null;
  lastSyncAt: string | null;
  status: "OK" | "PARTIAL" | "FAILED" | "NEVER";
  stale: boolean;
  note: string | null;
}

export interface NewsFeedResponse {
  ok: boolean;
  events: NewsFeedEvent[];
  sources: NewsFeedSource[];
  generatedAt: string;
  note?: string;
  error?: { code: string; message: string };
}
