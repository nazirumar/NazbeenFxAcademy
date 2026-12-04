/**
 * Row shape for the server-sealed "latest notifications" live query.
 * Kept outside `src/lib/realtime.ts` so the browser bundle can import the type
 * without touching the server-only sealing module.
 */
export interface LiveNotificationRow {
  id: string;
  title: string;
  message: string;
  type: string;
  action_url: string | null;
  read_at: string | null;
  created_at: string;
}
