import { PageHeader } from "@/components/shared/page-header";
import { JournalNav } from "@/components/journal/journal-nav";
import { TradeForm } from "@/components/journal/trade-form";
import { requireAuthenticatedUser } from "@/lib/authorization";
import {
  ensureJournalStarters,
  listAccounts,
  listMistakeLabels,
  listRules,
  listSetups,
  listStrategies,
  loadRiskTradeRows,
} from "@/modules/journal/data";
import { getPreferences } from "@/modules/journal/actions";
import { assessDailyRisk, parseRiskGuardrails, toTradeRiskContext } from "@/modules/journal/risk-guardrails";

export default async function NewTradePage() {
  const user = await requireAuthenticatedUser("/dashboard/journal/trades/new");
  await ensureJournalStarters(user.id);
  const now = new Date();
  const [accounts, strategies, setups, mistakes, preferences, rules, riskRows] = await Promise.all([
    listAccounts(user.id),
    listStrategies(user.id),
    listSetups(user.id),
    listMistakeLabels(user.id),
    getPreferences(user.id),
    listRules(user.id),
    loadRiskTradeRows(user.id, new Date(now.getTime() - 48 * 60 * 60 * 1000)),
  ]);
  const guardrailConfig = parseRiskGuardrails(rules);
  const guardrailSnapshot = assessDailyRisk({
    config: guardrailConfig,
    rows: riskRows,
    timezone: preferences.timezone || "UTC",
    now,
  });
  const defaultAccount = accounts.find((account) => account.id === preferences.defaultAccountId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Record a trade"
        description="Everything except the instrument, prices and status is optional — journal what you have. Closed trades need a close time and an exit price or a manually entered result."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Trading Journal", href: "/dashboard/journal" }, { label: "Trades", href: "/dashboard/journal/trades" }, { label: "New trade" }]}
      />
      <JournalNav />
      <TradeForm
        accounts={accounts.map((account) => ({
          id: account.id,
          name: account.name,
          baseCurrency: account.baseCurrency,
          initialBalanceMinor: account.initialBalance.toString(),
        }))}
        strategies={strategies.map((strategy) => ({ id: strategy.id, name: strategy.name }))}
        setups={setups.map((setup) => ({ id: setup.id, name: setup.name, strategyId: setup.strategyId }))}
        mistakeLabels={mistakes.map((mistake) => ({ id: mistake.id, label: mistake.label }))}
        riskContext={toTradeRiskContext(guardrailConfig, guardrailSnapshot)}
        initialValues={{
          accountId: defaultAccount?.id ?? "",
          accountCurrency: defaultAccount?.baseCurrency ?? "USD",
          session: preferences.defaultSession ?? "",
          entryTimeframe: preferences.defaultEntryTimeframe ?? "",
          plannedRiskPercent: preferences.defaultRiskPercent ? preferences.defaultRiskPercent.toString() : "",
        }}
      />
    </div>
  );
}
