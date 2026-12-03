import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { db } from "@/lib/db";

/** Admin learning console — every number is a real count. */
export default async function AdminLearningPage() {
  const [paths, pathEnrollments, skills, masteryStates, xpTotal, achievements, earned, goals] = await Promise.all([
    db.learningPath.count(),
    db.learningPathEnrollment.count(),
    db.skill.count({ where: { status: "ACTIVE" } }),
    db.studentSkill.count(),
    db.xPTransaction.aggregate({ _sum: { points: true } }),
    db.achievement.count({ where: { isActive: true } }),
    db.studentAchievement.count(),
    db.learningGoal.count(),
  ]);

  const sections = [
    { href: "/admin/learning/paths", label: "Paths", description: `${paths} path(s), ${pathEnrollments} enrollment(s). Stages, items, prerequisites, publish/archive.` },
    { href: "/admin/learning/skills", label: "Skills", description: `${skills} active skill(s), ${masteryStates} student mastery states. Structured criteria.` },
    { href: "/admin/learning/milestones", label: "Milestones", description: "Stage completion milestones across enrolled students." },
    { href: "/admin/learning/achievements", label: "Achievements", description: `${achievements} active achievement(s), ${earned} total awards. Declarative criteria.` },
    { href: "/admin/learning/xp-rules", label: "XP rules", description: `Ledger total ${xpTotal._sum.points ?? 0} XP across all students. Configure award rules and adjust with audit.` },
    { href: "/admin/learning/goals", label: "Goals", description: `${goals} learning goal(s) on the platform.` },
    { href: "/admin/learning/progress", label: "Progress", description: "Review real student progress across courses and paths." },
    { href: "/admin/learning/settings", label: "Settings", description: "Seeding, completion rules and engine documentation." },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Learning management"
        description="Personalized learning paths, skills, gamification and progress — powered by real learning records only."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Learning" }]}
      />
      <ul className="grid gap-3 sm:grid-cols-2">
        {sections.map((section) => (
          <li key={section.href} className="rounded-xl border border-border bg-surface p-4">
            <h2 className="text-sm font-semibold">
              <Link href={section.href} className="hover:text-primary hover:underline">{section.label}</Link>
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{section.description}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
