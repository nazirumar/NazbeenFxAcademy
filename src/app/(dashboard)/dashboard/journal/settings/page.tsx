import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { JournalNav } from "@/components/journal/journal-nav";
import { SettingsForms } from "@/components/journal/settings-forms";
import { CsvImport } from "@/components/journal/csv-import";
import { ExportPanel } from "@/components/journal/export-panel";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canAccessAnalytics } from "@/modules/journal/access";
import { ensureJournalStarters, listAccounts, listMistakeLabels, listRules } from "@/modules/journal/data";
import { formatMinor } from "@/modules/journal/trade-calculations";
import { getPreferences } from "@/modules/journal/actions";
import { CSV_TEMPLATE_COLUMNS } from "@/modules/journal/csv";

/**
 * Journal settings — accounts (journal classifications, never broker
 * connections), preferences, personal rules, mistake labels, and the
 * entitlement-gated CSV import/export tools.
 */
export default async function JournalSettingsPage() {
  const user = await requireAuthenticatedUser("/dashboard/journal/settings");
  await ensureJournalStarters(user.id);
  const [accounts, preferences, mistakes, rules, entitled] = await Promise.all([
    listAccounts(user.id, true),
    getPreferences(user.id),
    listMistakeLabels(user.id),
    listRules(user.id),
    canAccessAnalytics(user),
  ]);

  const accountList = await Promise.all(
    accounts.map(async (account) => ({
      id: account.id,
      name: account.name,
      brokerName: account.brokerName,
      accountType: account.accountType,
      baseCurrency: account.baseCurrency,
      initialBalance: formatMinor(account.initialBalance, account.baseCurrency),
      startingDate: account.startingDate?.toISOString().slice(0, 10) ?? "",
      notes: account.notes ?? "",
      archived: account.archived,
    })),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Journal settings"
        description="Accounts, preferences, personal rules and your data tools — everything here is private to your account."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Trading Journal", href: "/dashboard/journal" }, { label: "Settings" }]}
      />
      <JournalNav />

      <SettingsForms
        accounts={accountList}
        preferences={{
          timezone: preferences.timezone,
          defaultAccountId: preferences.defaultAccountId,
          defaultRiskPercent: preferences.defaultRiskPercent?.toString() ?? null,
          defaultSession: preferences.defaultSession,
          defaultEntryTimeframe: preferences.defaultEntryTimeframe,
        }}
        mistakeLabels={mistakes.map((mistake) => ({ id: mistake.id, label: mistake.label }))}
        rules={rules.map((rule) => ({ id: rule.id, ruleType: rule.ruleType, value: rule.value }))}
      />

      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">CSV export &amp; import</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Exports are formula-injection-safe CSVs of your own trades. Imports accept the documented Nazbeen
            template or a broker/platform export whose columns you map once, with per-row validation and a preview
            before anything is written. No broker account is connected.
          </p>
          <div className="mt-4">
            <ExportPanel accounts={accountList} entitled={entitled} templateColumns={[...CSV_TEMPLATE_COLUMNS]} />
          </div>
          <div className="mt-6">
            <CsvImport accounts={accountList.filter((account) => !account.archived)} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
