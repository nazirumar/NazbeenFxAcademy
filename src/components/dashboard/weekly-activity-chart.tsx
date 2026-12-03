export interface WeeklyPoint {
  date: string;
  seconds: number;
}

/**
 * Weekly study-activity bar chart — dependency-free SVG, rendered from real
 * StudySession rows. Accessible: a text summary accompanies the graphic and
 * each bar carries an aria-label.
 */
export function WeeklyActivityChart({ series, targetMinutes }: { series: WeeklyPoint[]; targetMinutes?: number | null }) {
  const maxSeconds = Math.max(60, ...series.map((p) => p.seconds));
  const totalMinutes = Math.round(series.reduce((sum, p) => sum + p.seconds, 0) / 60);
  const activeDays = series.filter((p) => p.seconds > 0).length;

  const dayFormatter = new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" });

  return (
    <div>
      <p className="text-sm text-muted-foreground">
        {totalMinutes > 0 ? (
          <>
            <span className="font-medium text-foreground">{totalMinutes} minutes</span> across{" "}
            {activeDays} of the last 7 days.
          </>
        ) : (
          "No tracked study time in the last 7 days yet."
        )}
        {targetMinutes ? ` Daily target: ${targetMinutes} min.` : null}
      </p>
      <div className="mt-4 flex h-28 items-end gap-2" role="img" aria-label="Bar chart of study minutes per day for the last 7 days">
        {series.map((point) => {
          const minutes = Math.round(point.seconds / 60);
          const heightPct = Math.round((point.seconds / maxSeconds) * 100);
          const label = `${dayFormatter.format(new Date(`${point.date}T00:00:00Z`))}: ${minutes} min`;
          return (
            <div key={point.date} className="flex min-w-0 flex-1 flex-col items-center gap-1">
              <div className="flex h-20 w-full items-end rounded-md bg-secondary/40" aria-hidden="true">
                <div
                  className="w-full rounded-md bg-primary/80"
                  style={{ height: `${Math.max(point.seconds > 0 ? 6 : 0, heightPct)}%` }}
                />
              </div>
              <span className="text-[10px] font-medium text-muted-foreground">
                {dayFormatter.format(new Date(`${point.date}T00:00:00Z`))}
              </span>
              <span className="sr-only">{label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
