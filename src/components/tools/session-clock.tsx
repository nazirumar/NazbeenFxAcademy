"use client";

import { useEffect, useMemo, useState } from "react";
import { Circle, Globe } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  FOREX_SESSIONS,
  SESSION_DISCLAIMER,
  formatCountdown,
  getAllSessionStatuses,
  getSessionOverlaps,
  type SessionOverlap,
  type SessionStatus,
} from "@/modules/tools/forex-sessions";

const REFRESH_INTERVAL_MS = 15_000;

function userTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/**
 * Session clock — recomputed from the pure engine on a low-frequency interval
 * (15s). Countdown minutes change slowly enough that this avoids constant
 * re-render churn; the interval is cleaned up on unmount.
 */
export function SessionClock() {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), REFRESH_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, []);

  const statuses: SessionStatus[] = useMemo(() => getAllSessionStatuses(now), [now]);
  const overlaps: SessionOverlap[] = useMemo(() => getSessionOverlaps(now).filter((o) => o.minutes > 0), [now]);
  const localTz = userTimezone();

  const localTimeFormatter = new Intl.DateTimeFormat("en", {
    timeZone: localTz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Globe className="size-4 text-primary" aria-hidden="true" /> Your clock
            </h2>
            <p className="text-sm tabular-nums text-foreground">
              {localTimeFormatter.format(now)} <span className="text-xs text-muted-foreground">({localTz})</span>
            </p>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {statuses.map((status) => {
              const boundaryDate = new Date(status.isOpen ? status.closesAt : status.opensAt);
              const boundaryLabel = new Intl.DateTimeFormat("en", {
                timeZone: localTz,
                weekday: "short",
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
              }).format(boundaryDate);
              return (
                <div key={status.sessionId} className="rounded-xl border border-border bg-card p-4" data-testid={`session-${status.sessionId}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{status.name}</p>
                      <p className="text-xs text-muted-foreground">{status.timezone} · {status.utcOffsetLabel}</p>
                    </div>
                    <Badge
                      variant="secondary"
                      className={
                        status.isOpen
                          ? "bg-success/15 text-success ring-1 ring-success/30"
                          : status.weekend
                            ? "bg-muted text-muted-foreground"
                            : "bg-warning/15 text-warning ring-1 ring-warning/30"
                      }
                    >
                      {status.isOpen ? "Open" : status.weekend ? "Weekend — closed" : "Closed"}
                    </Badge>
                  </div>
                  <dl className="mt-3 space-y-1.5 text-xs">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Local hours ({status.timezone})</dt>
                      <dd className="tabular-nums text-foreground">{status.localOpenLabel}–{status.localCloseLabel}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">{status.isOpen ? "Closes" : "Opens"} (your time)</dt>
                      <dd className="tabular-nums text-foreground">{boundaryLabel}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">{status.isOpen ? "Closes in" : "Opens in"}</dt>
                      <dd className="tabular-nums text-foreground" data-testid={`countdown-${status.sessionId}`}>{formatCountdown(status.minutesUntilChange)}</dd>
                    </div>
                  </dl>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">Session overlaps (next windows)</h2>
          {overlaps.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              No overlapping windows among the sessions&apos; next opening periods.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {overlaps.map((overlap) => (
                <li key={overlap.sessions.join("-")} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                  <span className="text-foreground">
                    {overlap.sessions[0]} ∩ {overlap.sessions[1]}
                  </span>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {overlap.minutes} minutes ({localTimeFormatter.format(new Date(overlap.from!))}–{localTimeFormatter.format(new Date(overlap.to!))} your time)
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
            <Circle className="mt-1 size-2.5 shrink-0 text-primary" aria-hidden="true" />
            {SESSION_DISCLAIMER}
          </p>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Session definitions (local wall time):{" "}
        {FOREX_SESSIONS.map(
          (session) =>
            `${session.name} ${String(session.openHour).padStart(2, "0")}:${String(session.openMinute).padStart(2, "0")}–${String(session.closeHour).padStart(2, "0")}:${String(session.closeMinute).padStart(2, "0")}`,
        ).join(", ")}. The clock
        updates every 15 seconds in your browser&apos;s timezone ({localTz}); daylight-saving transitions are handled through each
        session&apos;s IANA timezone — no fixed UTC offsets.
      </p>
    </div>
  );
}
