import { PageHeader } from "@/components/shared/page-header";
import { SkillEditor } from "@/components/learning/admin-controls";
import { Badge } from "@/components/ui/badge";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";
import { parseCriteria } from "@/modules/learning/skills";

/**
 * Admin skill manager. Mastery is evidence-based (lessons → quizzes →
 * instructor review), so the editor only exposes structured criteria — no
 * arbitrary code and no manual level assignment here.
 */
export default async function AdminSkillsPage() {
  await requireMinimumRole("ADMIN", "/admin/learning");
  const skills = await db.skill.findMany({
    include: { _count: { select: { studentSkills: true, assessments: true } } },
    orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Skills"
        description="Evidence-based mastery framework. Watching a lesson never grants proficiency — criteria are structured and shown to students as they progress."
        crumbs={[
          { label: "Admin", href: "/admin" },
          { label: "Learning", href: "/admin/learning" },
          { label: "Skills" },
        ]}
      />

      <section aria-label="Skill framework" className="space-y-2">
        {skills.length === 0 ? (
          <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">
            No skills yet. Create the first one below, or install the defaults with{" "}
            <code className="font-mono">npx tsx prisma/seed-learning.ts</code>.
          </p>
        ) : (
          <ul className="space-y-2">
            {skills.map((skill) => {
              const criteria = parseCriteria(skill.masteryCriteria);
              return (
                <li key={skill.id} className="rounded-xl border border-border bg-surface p-3">
                  <details>
                    <summary className="cursor-pointer list-none">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <div>
                          <span className="font-medium">{skill.name}</span>{" "}
                          <span className="ml-1 font-mono text-xs text-muted-foreground">{skill.slug}</span>
                          <p className="text-xs text-muted-foreground">
                            {skill.category} · lessons {criteria.lessonsRequired} · quiz passes{" "}
                            {criteria.quizzesRequired} at {criteria.passThresholdPercent}%
                            {criteria.repeatEvidenceRequired ? " · repeat evidence" : ""}
                            {criteria.instructorVerificationRequired ? " · instructor verification" : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <span>
                            {skill._count.studentSkills} student state(s) · {skill._count.assessments} evidence row(s)
                          </span>
                          <Badge variant={skill.status === "ACTIVE" ? "secondary" : "outline"}>
                            {skill.status.toLowerCase()}
                          </Badge>
                        </div>
                      </div>
                    </summary>
                    <div className="mt-3 border-t border-border pt-3">
                      <SkillEditor
                        skill={{
                          id: skill.id,
                          slug: skill.slug,
                          name: skill.name,
                          description: skill.description,
                          category: skill.category,
                          displayOrder: skill.displayOrder,
                          lessonsRequired: criteria.lessonsRequired,
                          quizzesRequired: criteria.quizzesRequired,
                          passThresholdPercent: criteria.passThresholdPercent,
                          repeatEvidenceRequired: criteria.repeatEvidenceRequired,
                          instructorVerificationRequired: criteria.instructorVerificationRequired,
                          status: skill.status,
                        }}
                      />
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-label="Create skill" className="rounded-xl border border-border bg-surface p-4">
        <h2 className="mb-3 text-sm font-semibold">Create skill</h2>
        <SkillEditor skill={null} />
      </section>
    </div>
  );
}
