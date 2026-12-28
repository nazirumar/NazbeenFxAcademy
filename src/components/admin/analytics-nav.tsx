import Link from "next/link";
import { rangeQueryString } from "@/modules/admin/analytics/filters";

interface AnalyticsNavProps {
  current: "overview" | "courses" | "students" | "revenue" | "content" | "courses/[id]";
  normalized: { range: "today" | "7d" | "30d" | "90d" | "year" | "custom"; from?: string; to?: string };
  extraParams?: Record<string, string | undefined>;
  invalidCustomRange?: boolean;
}

const TABS = [
  ["overview", "Overview"],
  ["students", "Student learning"],
  ["courses", "Course performance"],
  ["revenue", "Revenue"],
  ["content", "Content performance"],
] as const;

export function AnalyticsNav({ current, normalized, extraParams, invalidCustomRange }: AnalyticsNavProps) {
  const qs = (overrides: Record<string, string | undefined> = {}) => {
    const params = new URLSearchParams(rangeQueryString(normalized));
    for (const [key, value] of Object.entries({ ...extraParams, ...overrides })) {
      if (value !== undefined) params.set(key, value);
    }
    return params.toString();
  };
  const base = (tab: string) => tab === "overview" ? "/admin/analytics" : `/admin/analytics/${tab}`;

  return (
    <div className="space-y-3">
      {invalidCustomRange ? (
        <p role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
          Invalid custom date range. Use YYYY-MM-DD for both dates (maximum 366 days); showing Last 30 days instead.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Analytics sections" className="flex flex-wrap gap-1.5 text-xs">
          {TABS.map(([key, label]) => (
            <Link key={key} href={`${base(key)}?${qs()}`} className={`rounded-md border border-border px-2.5 py-1.5 ${current === key ? "bg-primary/10 text-primary" : "bg-surface hover:text-primary"}`}>{label}</Link>
          ))}
        </nav>
        {current !== "overview" && current !== "content" ? (
          <a href={`/api/admin/analytics/export?dataset=${current}&${qs()}`} className="rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs hover:text-primary">Export CSV ↓</a>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {(["today", "7d", "30d", "90d", "year"] as const).map((key) => (
          <Link key={key} href={`${base(current)}?${qs({ range: key, from: undefined, to: undefined })}`} className={`rounded-md border border-border px-2 py-1 ${normalized.range === key ? "bg-primary/10 text-primary" : "bg-surface hover:text-primary"}`}>{key === "year" ? "This year" : key === "today" ? "Today" : key}</Link>
        ))}
        <form className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-surface px-2 py-1.5" action={base(current)} method="get">
          <input type="hidden" name="range" value="custom" />
          <label className="flex items-center gap-1">From <input name="from" type="date" defaultValue={normalized.from} className="rounded border border-border bg-background px-1.5 py-0.5" /></label>
          <label className="flex items-center gap-1">To <input name="to" type="date" defaultValue={normalized.to} className="rounded border border-border bg-background px-1.5 py-0.5" /></label>
          <button type="submit" className="rounded border border-border bg-background px-2 py-0.5 hover:text-primary">Apply</button>
        </form>
        <span className="text-muted-foreground">UTC dates · max 366 days</span>
      </div>
    </div>
  );
}
