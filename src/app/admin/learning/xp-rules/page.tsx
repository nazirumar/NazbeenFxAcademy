import { PageHeader } from "@/components/shared/page-header";
import { XpRuleEditor } from "@/components/learning/admin-controls";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";

/** Admin XP configuration + audited manual adjustments. */
export default async function AdminXpRulesPage() {
  await requireMinimumRole("ADMIN", "/admin/learning");
  const rules = await db.xPRule.findMany({ orderBy: { eventType: "asc" } });

  return (
    <div className="space-y-6">
      <PageHeader
        title="XP rules"
        description="Points reward learning only — the event enum cannot express deposits, profits, volume, leverage or trade counts. All awards run server-side with idempotency keys; adjustments are audited."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Learning", href: "/admin/learning" }, { label: "XP Rules" }]}
      />
      {rules.length === 0 ? (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No rules configured — run <code className="font-mono">npx tsx prisma/seed-learning.ts</code>.</p>
      ) : (
        <XpRuleEditor rules={rules.map((rule) => ({ eventType: rule.eventType, points: rule.points, description: rule.description, enabled: rule.enabled }))} />
      )}
    </div>
  );
}
