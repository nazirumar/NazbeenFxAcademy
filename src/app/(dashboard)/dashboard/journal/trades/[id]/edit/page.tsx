import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { JournalNav } from "@/components/journal/journal-nav";
import { TradeForm } from "@/components/journal/trade-form";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getOwnedTrade, listAccounts, listMistakeLabels, listSetups, listStrategies } from "@/modules/journal/data";

/** Trade edit — pre-fills the shared form; ownership enforced (404 otherwise). */
export default async function EditTradePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireAuthenticatedUser("/dashboard/journal/trades");
  const { id } = await params;
  const [trade, accounts, strategies, setups, mistakes] = await Promise.all([
    getOwnedTrade(user.id, id),
    listAccounts(user.id),
    listStrategies(user.id),
    listSetups(user.id),
    listMistakeLabels(user.id),
  ]);
  if (!trade) notFound();

  const fmt = (date: Date | null) => (date ? date.toISOString().slice(0, 16) : "");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Edit trade"
        description="Corrections keep the audit trail honest: status transitions are validated server-side, manual results stay manual, and original recorded values are preserved until you save."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Trading Journal", href: "/dashboard/journal" }, { label: "Trades", href: "/dashboard/journal/trades" }, { label: "Edit" }]}
      />
      <JournalNav />
      <TradeForm
        tradeId={trade.id}
        accounts={accounts.map((account) => ({ id: account.id, name: account.name, baseCurrency: account.baseCurrency }))}
        strategies={strategies.map((strategy) => ({ id: strategy.id, name: strategy.name }))}
        setups={setups.map((setup) => ({ id: setup.id, name: setup.name, strategyId: setup.strategyId }))}
        mistakeLabels={mistakes.map((mistake) => ({ id: mistake.id, label: mistake.label }))}
        initialValues={{
          accountId: trade.accountId ?? "",
          symbol: trade.symbol,
          instrumentCategory: trade.instrumentCategory,
          direction: trade.direction,
          status: trade.status,
          strategyId: trade.strategyId ?? "",
          setupId: trade.setupId ?? "",
          tags: trade.tags.join(", "),
          entryPrice: trade.entryPrice.toString(),
          exitPrice: trade.exitPrice?.toString() ?? "",
          stopLossPrice: trade.stopLossPrice?.toString() ?? "",
          takeProfitPrice: trade.takeProfitPrice?.toString() ?? "",
          lotSize: trade.lotSize?.toString() ?? "",
          contractSize: trade.contractSize?.toString() ?? "",
          pipSize: trade.pipSize?.toString() ?? "",
          accountCurrency: trade.accountCurrency,
          conversionRate: trade.conversionRate?.toString() ?? "",
          plannedRisk: trade.plannedRiskMinor !== null ? (trade.plannedRiskMinor / 100n).toString() : "",
          manualNetResult: trade.pnlMethod === "MANUAL_ENTRY" && trade.netPnlMinor !== null ? (trade.netPnlMinor / 100n).toString() : "",
          manualGrossResult: trade.pnlMethod === "MANUAL_ENTRY" && trade.grossPnlMinor !== null ? (trade.grossPnlMinor / 100n).toString() : "",
          commission: trade.commissionMinor !== null ? (trade.commissionMinor / 100n).toString() : "",
          swap: trade.swapMinor !== null ? (trade.swapMinor / 100n).toString() : "",
          fees: trade.feesMinor !== null ? (trade.feesMinor / 100n).toString() : "",
          openAt: fmt(trade.openAt),
          closeAt: fmt(trade.closeAt),
          entryTimeframe: trade.entryTimeframe ?? "",
          higherTimeframe: trade.higherTimeframe ?? "",
          session: trade.session ?? "",
          entryReasoning: trade.entryReasoning ?? "",
          exitReasoning: trade.exitReasoning ?? "",
          managementNotes: trade.managementNotes ?? "",
          emotionsBefore: trade.emotionsBefore ?? "",
          emotionsDuring: trade.emotionsDuring ?? "",
          emotionsAfter: trade.emotionsAfter ?? "",
          disciplineRating: trade.disciplineRating?.toString() ?? "",
          lessonsLearned: trade.lessonsLearned ?? "",
          mistakes: trade.mistakes.map((mistake) => mistake.label),
        }}
      />
    </div>
  );
}
