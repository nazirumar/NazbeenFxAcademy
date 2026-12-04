"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRealtimeClient, type SealedLiveQuery } from "@neon/realtime/client";
import { RealtimeProvider, useLiveQuery } from "@neon/realtime-react";
import type { LiveNotificationRow } from "@/types/realtime";

interface LivePayload {
  query: SealedLiveQuery<LiveNotificationRow>;
  initialData: readonly LiveNotificationRow[];
}

/**
 * Subscribes to the server-sealed notification query and calls `onSignal`
 * whenever the authoritative rows change (a new notification, or one marked
 * read). The dropdown then refetches its normal API so pagination and unread
 * counts always come from the database. Renders nothing.
 *
 * Without NEXT_PUBLIC_NEON_REALTIME_URL this component is inert and the bell
 * keeps its existing polling behaviour.
 */
export function NotificationLiveSignal({ onSignal }: { onSignal: () => void }) {
  const url = process.env.NEXT_PUBLIC_NEON_REALTIME_URL;
  const [payload, setPayload] = useState<LivePayload | null>(null);
  const client = useMemo(() => (url ? createRealtimeClient({ url }) : null), [url]);

  useEffect(() => {
    if (!client) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/me/notifications/live", { cache: "no-store" });
        if (!response.ok) return;
        const body = (await response.json()) as {
          ok: boolean;
          data?: LivePayload & { configured?: boolean };
        };
        if (!cancelled && body.ok && body.data?.query) setPayload(body.data);
      } catch {
        // Realtime is additive: on any failure the existing poll still works.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client]);

  if (!client || !payload) return null;

  return (
    <RealtimeProvider client={client}>
      <LiveSignal query={payload.query} initialData={payload.initialData} onSignal={onSignal} />
    </RealtimeProvider>
  );
}

function LiveSignal({
  query,
  initialData,
  onSignal,
}: {
  query: SealedLiveQuery<LiveNotificationRow>;
  initialData: readonly LiveNotificationRow[];
  onSignal: () => void;
}) {
  const refreshQuery = useCallback(async () => {
    const response = await fetch("/api/me/notifications/live", { cache: "no-store" });
    const body = (await response.json()) as { ok: boolean; data?: LivePayload };
    if (!body.ok || !body.data?.query) throw new Error("live_query_unavailable");
    return body.data.query;
  }, []);

  const { data } = useLiveQuery(query, { initialData, refreshQuery });

  const handler = useRef(onSignal);
  useEffect(() => {
    handler.current = onSignal;
  }, [onSignal]);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false; // initialData is the state the page already shows
      return;
    }
    if (data) handler.current();
  }, [data]);

  return null;
}
