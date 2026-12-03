"use client";

import { useEffect, useRef } from "react";

/**
 * Study-time tracker.
 *
 * Counts wall-clock seconds ONLY while the tab is visible (document
 * visibilityState === "visible") and reports a chunk to the server every five
 * minutes and when the page is hidden or unloaded. The server independently
 * clamps and caps durations (see modules/study/service.ts), so tampering with
 * this client cannot inflate learning statistics.
 *
 * Nothing renders — mount once inside the dashboard layout.
 */
export function StudyTimeTracker() {
  const accumulatedRef = useRef(0);
  const sendingRef = useRef(false);

  useEffect(() => {
    async function send(): Promise<void> {
      if (sendingRef.current) return;
      const seconds = Math.floor(accumulatedRef.current);
      if (seconds < 30) return;
      sendingRef.current = true;
      const startedAt = new Date(Date.now() - seconds * 1000).toISOString();
      accumulatedRef.current = 0;
      try {
        await fetch("/api/me/study-sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ durationSeconds: seconds, startedAt }),
          keepalive: true,
        });
      } catch {
        // Best-effort: a failed chunk is dropped rather than queued —
        // understating study time is acceptable, overstating is not.
      } finally {
        sendingRef.current = false;
      }
    }

    function onVisibility(): void {
      if (document.visibilityState === "visible") return;
      // Leaving the tab stops the clock and flushes what was counted.
      void send();
    }

    const ticker = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        accumulatedRef.current += 1;
        if (accumulatedRef.current >= 300) void send();
      }
    }, 1000);

    const beforeUnload = (): void => {
      void send();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", beforeUnload);
    return () => {
      window.clearInterval(ticker);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", beforeUnload);
      void send();
    };
  }, []);

  return null;
}
