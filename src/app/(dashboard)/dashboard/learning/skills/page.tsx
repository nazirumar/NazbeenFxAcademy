import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { listStudentSkills } from "@/modules/learning/skills";
import type { MasteryLevel } from "@prisma/client";

export const metadata = { title: "Skills — Nazbeen Academy" };

const masteryCopy: Record<MasteryLevel, { label: string; className: string }> = {
  NOT_STARTED: { label: "Not started", className: "text-muted-foreground" },
  LEARNING: { label: "Learning", className: "bg-primary/10 text-primary ring-1 ring-primary/25" },
  PRACTISING: { label: "Practising", className: "bg-primary/10 text-primary ring-1 ring-primary/25" },
  DEVELOPING: { label: "Developing", className: "bg-warning/15 text-warning ring-1 ring-warning/30" },
  DEMONSTRATED: { label: "Demonstrated", className: "bg-success/15 text-success ring-1 ring-success/30" },
};

/**
 * Student skill map. Every level is derived from recorded evidence (lesson
 * completions, quiz passes, instructor review) — an empty map means the
 * evidence does not exist yet, not that the feature is missing.
 */
export default async function StudentSkillsPage() {
  const user = await requireAuthenticatedUser("/dashboard/learning/skills");
  const rows = await listStudentSkills(user.id);

  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const list = groups.get(row.skill.category) ?? [];
    list.push(row);
    groups.set(row.skill.category, list);
  }

  const demonstrated = rows.filter((row) => row.mastery === "DEMONSTRATED").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Skills"
        description="Your skill map, computed from real evidence. Levels advance as you complete related lessons, pass quizzes at the required threshold, and — where configured — get instructor verification."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "My Learning", href: "/dashboard/learning" }, { label: "Skills" }]}
      />

      <p className="text-sm text-muted-foreground">
        {rows.length === 0
          ? "No skills are published yet."
          : `${demonstrated} of ${rows.length} skills demonstrated.`}
      </p>

      {rows.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            The skill framework is empty on this deployment. Once an administrator publishes skills
            and your learning activity is recorded, your mastery levels appear here.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-8">
          {[...groups.entries()].map(([category, skills]) => (
            <section key={category} aria-label={category} className="space-y-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                {category}
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {skills.map(({ skill, mastery, evidenceSummary, instructorVerified }) => {
                  const level: MasteryLevel = mastery ?? "NOT_STARTED";
                  const copy = masteryCopy[level] ?? masteryCopy.NOT_STARTED;
                  return (
                    <Card key={skill.id}>
                      <CardContent className="space-y-2 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-medium text-foreground">{skill.name}</p>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {instructorVerified ? (
                              <Badge variant="outline" className="text-[10px]">
                                verified
                              </Badge>
                            ) : null}
                            <Badge variant="secondary" className={copy.className}>
                              {copy.label}
                            </Badge>
                          </div>
                        </div>
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          {skill.description}
                        </p>
                        <p className="text-[11px] leading-relaxed text-muted-foreground">
                          {evidenceSummary ?? "No related evidence recorded yet."}
                        </p>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
