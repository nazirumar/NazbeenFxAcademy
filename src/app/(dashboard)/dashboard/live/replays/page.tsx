import { CirclePlay, Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { listReplaysForViewer } from "@/modules/live/materials";

const ACCESS_LABELS: Record<string, string> = {
  SESSION_ACCESS: "Registered participants",
  COURSE_ONLY: "Course students",
  MEMBERS: "All members",
  PUBLIC: "Public",
};

/** Replay library — available recordings; locked rows show their access rule. */
export default async function ReplaysPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireAuthenticatedUser("/dashboard/live/replays");
  const query = await searchParams;
  const page = Number(query.page ?? "1") || 1;
  const library = await listReplaysForViewer(user, page);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Replay library"
        description="Published session recordings. Access follows each replay's rules — participation, course enrollment or membership."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Live Learning", href: "/dashboard/live" }, { label: "Replays" }]}
      />
      {library.rows.length === 0 ? (
        <EmptyState icon={CirclePlay} title="No published replays yet" description="Recordings appear here after instructors publish them — availability is configured per session." />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {library.rows.map((row) => (
            <li key={row.sessionId} className="rounded-xl border border-border bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold">
                    {row.canWatch ? (
                      <a href={`/api/live/recordings/${row.sessionId}/watch`} className="inline-flex items-center gap-1.5 hover:text-primary hover:underline">
                        <CirclePlay className="size-4 text-primary" aria-hidden /> {row.title}
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        <Lock className="size-4 text-muted-foreground" aria-hidden /> {row.title}
                      </span>
                    )}
                  </h3>
                  <p className="mt-1 text-sm text-muted-foreground">{row.sessionTitle}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Session: {new Intl.DateTimeFormat("en", { timeZone: row.timezone, dateStyle: "medium", timeStyle: "short" }).format(row.startsAt)}
                  </p>
                </div>
                <Badge variant="secondary" className="font-normal">{ACCESS_LABELS[row.accessLevel] ?? row.accessLevel}</Badge>
              </div>
              {!row.canWatch ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  {row.accessLevel === "SESSION_ACCESS" ? "Register for this session (or attended it) to unlock the replay." : row.accessLevel === "COURSE_ONLY" ? "Enroll in the linked course to unlock this replay." : "Members can watch this replay from the session page."}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
