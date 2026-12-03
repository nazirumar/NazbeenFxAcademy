import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { JournalNav } from "@/components/journal/journal-nav";
import { PnlBadge, PnlText } from "@/components/journal/pnl";
import { TradeStatusActions } from "@/components/journal/trade-status-actions";
import { TradeAttachments } from "@/components/journal/attachments";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getOwnedTrade } from "@/modules/journal/data";
import { fromMinorUnits, CURRENCY_DECIMALS } from "@/modules/journal/trade-calculations";
import { storageConfigured } from "@/lib/storage";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-b border-border/60 py-2 last:border-b-0">
      <span className="text-xs uppercase tracking-wide text-muted-foreground">{label}</span>
      <span className="text-sm text-foreground">{children}</span>
    </div>
  );
}

/** Trade detail — ownership enforced via getOwnedTrade (404 for foreign ids). */
export default async function TradeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireAuthenticatedUser("/dashboard/journal/trades");
  const { id } = await params;
  const trade = await getOwnedTrade(user.id, id);
  if (!trade) notFound();

  const currency = trade.accountCurrency;
  const decimals = CURRENCY_DECIMALS[currency] ?? 2;
  const money = (minor: bigint | null) =>
    minor === null ? "—" : `${minor > 0n ? "+" : minor < 0n ? "−" : ""}${currency} ${fromMinorUnits(minor < 0n ? -minor : minor, currency).toFixed(decimals)}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${trade.symbol} · ${trade.direction}`}
        description={`Recorded ${trade.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC — status ${trade.status}. ${trade.pnlMethod === "MANUAL_ENTRY" ? "The result below was entered manually by you." : "The result below was calculated by the journal engine."}`}
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Trading Journal", href: "/dashboard/journal" }, { label: "Trades", href: "/dashboard/journal/trades" }, { label: trade.symbol }]}
      />
      <JournalNav />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Badge variant="secondary">{trade.status}</Badge>
          <PnlBadge minor={trade.netPnlMinor} currency={currency} />
          <PnlText minor={trade.netPnlMinor} currency={currency} size="lg" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href={`/dashboard/journal/trades/${trade.id}/edit`}>Edit trade</Link>
          </Button>
          <TradeStatusActions tradeId={trade.id} status={trade.status} />
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardContent className="p-6">
            <h2 className="text-sm font-semibold text-foreground">Prices &amp; size</h2>
            <div className="mt-2">
              <Field label="Entry price">{trade.entryPrice.toString()}</Field>
              <Field label="Exit price">{trade.exitPrice?.toString() ?? "—"}</Field>
              <Field label="Stop-loss / take-profit">
                {trade.stopLossPrice?.toString() ?? "—"} / {trade.takeProfitPrice?.toString() ?? "—"}
              </Field>
              <Field label="Lot size → units">{trade.lotSize?.toString() ?? "—"} → {trade.positionUnits?.toLocaleString("en") ?? "—"}</Field>
              <Field label="Instrument category">{trade.instrumentCategory}</Field>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <h2 className="text-sm font-semibold text-foreground">Result ({trade.pnlMethod === "MANUAL_ENTRY" ? "manual entry" : "journal-calculated"})</h2>
            <div className="mt-2">
              <Field label="Gross P&L">{money(trade.grossPnlMinor)}</Field>
              <Field label="Commission / swap / fees">
                {money(trade.commissionMinor)} / {money(trade.swapMinor)} / {money(trade.feesMinor)}
              </Field>
              <Field label="Net P&L">{money(trade.netPnlMinor)}</Field>
              <Field label="Planned risk">{money(trade.plannedRiskMinor)}{trade.plannedRiskPercent ? ` (${trade.plannedRiskPercent.toString()}%)` : ""}</Field>
              <Field label="R-multiple">{trade.rMultiple?.toString() ?? "—"}</Field>
              {trade.conversionRate ? <Field label="Conversion rate used">{trade.conversionRate.toString()} (your supplied rate)</Field> : null}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <h2 className="text-sm font-semibold text-foreground">Timing &amp; classification</h2>
            <div className="mt-2">
              <Field label="Open / close">
                {trade.openAt.toISOString().slice(0, 16).replace("T", " ")} → {trade.closeAt?.toISOString().slice(0, 16).replace("T", " ") ?? "—"} UTC
              </Field>
              <Field label="Timeframes">{trade.entryTimeframe ?? "—"} → {trade.higherTimeframe ?? "—"}</Field>
              <Field label="Session">{trade.session ?? "—"}</Field>
              <Field label="Strategy / setup">{trade.strategy?.name ?? "—"} / {trade.setup?.name ?? "—"}</Field>
              <Field label="Tags">{trade.tags.length > 0 ? trade.tags.join(", ") : "—"}</Field>
              <Field label="Account">{trade.account?.name ?? "—"}</Field>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <h2 className="text-sm font-semibold text-foreground">Reflection</h2>
            <div className="mt-2">
              <Field label="Entry reasoning">{trade.entryReasoning ?? "—"}</Field>
              <Field label="Exit reasoning">{trade.exitReasoning ?? "—"}</Field>
              <Field label="Management notes">{trade.managementNotes ?? "—"}</Field>
              <Field label="Emotions (before / during / after)">
                {trade.emotionsBefore ?? "—"} / {trade.emotionsDuring ?? "—"} / {trade.emotionsAfter ?? "—"}
              </Field>
              <Field label="Discipline rating">{trade.disciplineRating ?? "—"}/10</Field>
              <Field label="Lessons learned">{trade.lessonsLearned ?? "—"}</Field>
              <Field label="Mistakes">
                {trade.mistakes.length > 0 ? trade.mistakes.map((mistake) => mistake.label).join(", ") : "None recorded"}
              </Field>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">Screenshots &amp; attachments</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Private to your account — images are served only through an ownership-checked route.
          </p>
          <div className="mt-4">
            <TradeAttachments
              tradeId={trade.id}
              screenshots={trade.screenshots.map((screenshot) => ({
                id: screenshot.id,
                kind: screenshot.kind,
                createdAt: screenshot.createdAt.toISOString(),
                sizeBytes: screenshot.sizeBytes,
              }))}
              storageConfigured={storageConfigured()}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
