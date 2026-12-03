import { PageHeader } from "@/components/shared/page-header";
import { JournalNav } from "@/components/journal/journal-nav";
import { StrategyManager } from "@/components/journal/strategy-forms";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { ensureJournalStarters, listSetups, listStrategies } from "@/modules/journal/data";

export default async function StrategiesPage() {
  const user = await requireAuthenticatedUser("/dashboard/journal/strategies");
  await ensureJournalStarters(user.id);
  const [strategies, setups] = await Promise.all([
    listStrategies(user.id, true),
    listSetups(user.id),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Strategies &amp; setups"
        description="Classify your trades the way you actually think — strategies, setups and their rules live here, fully editable and removable, private to your account."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Trading Journal", href: "/dashboard/journal" }, { label: "Strategies" }]}
      />
      <JournalNav />
      <StrategyManager
        strategies={strategies.map((strategy) => ({
          id: strategy.id,
          name: strategy.name,
          description: strategy.description,
          approach: strategy.approach,
          instruments: strategy.instruments,
          sessions: strategy.sessions,
          timeframes: strategy.timeframes,
          riskRules: strategy.riskRules,
          entryCriteria: strategy.entryCriteria,
          exitCriteria: strategy.exitCriteria,
          archived: strategy.archived,
        }))}
        setups={setups.map((setup) => ({ id: setup.id, name: setup.name, strategyId: setup.strategyId, description: setup.description }))}
      />
    </div>
  );
}
