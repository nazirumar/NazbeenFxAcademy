import { requireApiUser } from "@/lib/api";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { canAccessAnalytics } from "@/modules/journal/access";
import { db } from "@/lib/db";
import { csvHeaderRow, CSV_EXPORT_COLUMNS, csvRow } from "@/modules/journal/csv";

/**
 * GET /api/journal/export?accountId&from&to&status
 * Server-side CSV export of the caller's OWN trades, formula-injection-safe.
 * Entitlement-gated per the Phase 05 pricing configuration (analytics &
 * exports are Pro/Mentorship features) — enforced here, not in the UI.
 */
export async function GET(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const limiter = await rateLimit(`journal:export:${user.id}`, API_RATE_LIMITS.journalExport);
  if (!limiter.allowed) {
    return Response.json({ ok: false, error: { code: "RATE_LIMITED", message: "Export limit reached — try again shortly." } }, { status: 429 });
  }

  if (!(await canAccessAnalytics(user))) {
    return Response.json(
      { ok: false, error: { code: "FORBIDDEN", message: "Journal analytics and exports are part of the Pro plan — upgrade in Billing to export your data." } },
      { status: 403 },
    );
  }

  const url = new URL(request.url);
  const accountId = url.searchParams.get("accountId") ?? undefined;
  const statusParam = url.searchParams.get("status")?.toUpperCase();
  const status = statusParam === "OPEN" || statusParam === "CLOSED" || statusParam === "CANCELLED" ? statusParam : undefined;
  const fromParam = url.searchParams.get("from");
  const toParam = url.searchParams.get("to");
  const from = fromParam && /^\d{4}-\d{2}-\d{2}$/.test(fromParam) ? new Date(`${fromParam}T00:00:00Z`) : undefined;
  const to = toParam && /^\d{4}-\d{2}-\d{2}$/.test(toParam) ? new Date(`${toParam}T23:59:59Z`) : undefined;

  const trades = await db.journalTrade.findMany({
    where: {
      userId: user.id,
      ...(accountId ? { accountId } : {}),
      ...(status ? { status } : {}),
      ...(from || to ? { closeAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    },
    orderBy: { openAt: "desc" },
    include: { strategy: { select: { name: true } } },
    take: 5000,
  });

  const lines = [csvHeaderRow([...CSV_EXPORT_COLUMNS])];
  for (const trade of trades) {
    lines.push(
      csvRow([
        trade.symbol,
        trade.instrumentCategory,
        trade.direction,
        trade.status,
        trade.accountCurrency,
        trade.entryPrice.toString(),
        trade.exitPrice?.toString() ?? "",
        trade.stopLossPrice?.toString() ?? "",
        trade.takeProfitPrice?.toString() ?? "",
        trade.lotSize?.toString() ?? "",
        trade.pnlMethod,
        trade.netPnlMinor?.toString() ?? "",
        trade.grossPnlMinor?.toString() ?? "",
        trade.commissionMinor?.toString() ?? "",
        trade.swapMinor?.toString() ?? "",
        trade.feesMinor?.toString() ?? "",
        trade.rMultiple?.toString() ?? "",
        trade.openAt.toISOString(),
        trade.closeAt?.toISOString() ?? "",
        trade.session ?? "",
        trade.entryTimeframe ?? "",
        trade.strategy?.name ?? "",
        trade.tags.join("|"),
        trade.entryReasoning ?? "",
        trade.exitReasoning ?? "",
        trade.lessonsLearned ?? "",
      ]),
    );
  }

  const filename = `nazbeen-journal-export-${new Date().toISOString().slice(0, 10)}.csv`;
  return new Response(`${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
