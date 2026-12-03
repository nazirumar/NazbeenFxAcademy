import { jsonResult, requireApiUser } from "@/lib/api";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { canAccessAnalytics } from "@/modules/journal/access";
import { getOwnedAccount, getOwnedStrategy } from "@/modules/journal/data";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { Decimal } from "decimal.js";
import {
  buildImportPreview,
  CSV_IMPORT_MAX_BYTES,
  parseCsv,
  CsvParseError,
  type CsvRowReport,
} from "@/modules/journal/csv";
import { computeTradeResult, toMinorUnits } from "@/modules/journal/trade-calculations";

/**
 * POST /api/journal/import — validated CSV import (mode=preview|confirm).
 * Entitlement-gated like the export. Preview parses + validates every row
 * and reports invalid rows; confirm inserts ONLY the valid rows in one
 * transaction after a final re-validation. Duplicates (already in the
 * journal or inside the file) are reported and skipped, never discarded
 * silently.
 */
export async function POST(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const limiter = rateLimit(`journal:import:${user.id}`, API_RATE_LIMITS.journalImport);
  if (!limiter.allowed) {
    return jsonResult({ ok: false as const, error: { code: "RATE_LIMITED" as const, message: "Import limit reached (5 per hour) — try again later." } });
  }
  if (!(await canAccessAnalytics(user))) {
    return jsonResult({ ok: false as const, error: { code: "FORBIDDEN" as const, message: "CSV import is part of the Pro plan — upgrade in Billing to import your data." } }, 403);
  }

  const form = await request.formData().catch(() => null);
  if (!form) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "A multipart form with the CSV file is required." } });
  }
  const file = form.get("file");
  const mode = String(form.get("mode") ?? "preview");
  const accountId = String(form.get("accountId") ?? "");
  if (!(file instanceof File)) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "Attach the CSV file you want to import." } });
  }
  if (file.size > CSV_IMPORT_MAX_BYTES) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "The CSV is larger than 512 KB — split the file." } });
  }
  if (!accountId) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "Choose which journal account the trades belong to." } });
  }
  const account = await getOwnedAccount(user.id, accountId);
  if (!account) {
    return jsonResult({ ok: false as const, error: { code: "NOT_FOUND" as const, message: "Account not found." } }, 404);
  }

  const text = await file.text();
  let parsed;
  try {
    parsed = parseCsv(text.replace(/^\uFEFF/, "")); // strip BOM
  } catch (error) {
    const message = error instanceof CsvParseError ? error.message : "The file could not be parsed as CSV.";
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message } });
  }

  const preview = buildImportPreview(parsed);
  if (!preview.ok) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: preview.error } });
  }

  if (mode !== "confirm") {
    return jsonResult({ ok: true as const, data: { stage: "preview" as const, ...preview.preview } });
  }

  // Confirm: re-validate and insert only the valid rows (transaction).
  const validRows: CsvRowReport[] = preview.preview.validRows;
  if (validRows.length === 0) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "There are no valid rows to import." } });
  }

  // Existing duplicates in the journal (same account+symbol+direction+open+entry).
  const existingKeys = new Set(
    (
      await db.journalTrade.findMany({
        where: { userId: user.id, accountId },
        select: { symbol: true, direction: true, openAt: true, entryPrice: true },
        take: 10000,
      })
    ).map((trade) => `${trade.symbol}|${trade.direction}|${trade.openAt.toISOString()}|${new Decimal(trade.entryPrice.toString()).toString()}`),
  );

  let imported = 0;
  let duplicates = 0;
  const skipped: string[] = [];
  const seenKeys = new Set<string>();

  await db.$transaction(async (tx) => {
    for (const report of validRows) {
      if (!report.row) continue;
      const row = report.row;
      const openAt = new Date(`${row.openAt.length === 16 ? row.openAt : row.openAt.slice(0, 16)}Z`);
      const key = `${row.symbol.toUpperCase()}|${row.direction}|${openAt.toISOString()}|${new Decimal(row.entryPrice).toString()}`;
      if (existingKeys.has(key) || seenKeys.has(key)) {
        duplicates += 1;
        skipped.push(`Row ${report.rowNumber}: already in the journal (duplicate).`);
        continue;
      }
      seenKeys.add(key);
      const status = row.status;
      const closeAt = row.closeAt ? new Date(`${row.closeAt.length === 16 ? row.closeAt : row.closeAt.slice(0, 16)}Z`) : null;
      const currency = row.accountCurrency.toUpperCase();
      const toMinor = (raw: string | undefined): bigint | null => (raw ? toMinorUnits(raw, currency) : null);
      const plannedRiskMinor = toMinor(row.plannedRisk);
      const commissionMinor = toMinor(row.commission);
      const swapMinor = toMinor(row.swap);
      const feesMinor = toMinor(row.fees);

      // Result resolution: a supplied netResult is MANUAL_ENTRY; otherwise
      // closed trades are computed by the same engine as the manual form.
      let grossMinor: bigint | null = null;
      let netMinor: bigint | null = null;
      let pnlMethod: "JOURNAL_CALCULATED" | "MANUAL_ENTRY" = "MANUAL_ENTRY";
      let rMultiple: Decimal | null = null;
      if (row.netResult) {
        netMinor = toMinorUnits(row.netResult, currency);
      } else if (status === "CLOSED") {
        const outcome = computeTradeResult({
          symbol: row.symbol,
          instrumentCategory: row.instrumentCategory,
          direction: row.direction,
          accountCurrency: currency,
          entryPrice: row.entryPrice,
          exitPrice: row.exitPrice,
          lotSize: row.lotSize,
          contractSize: row.contractSize,
          pipSize: row.pipSize,
          conversionRate: row.conversionRate,
          commissionMinor: commissionMinor ?? undefined,
          swapMinor: swapMinor ?? undefined,
          feesMinor: feesMinor ?? undefined,
          plannedRiskMinor: plannedRiskMinor ?? undefined,
        });
        if (!outcome.ok) {
          skipped.push(`Row ${report.rowNumber}: ${outcome.error}`);
          continue;
        }
        grossMinor = outcome.result.grossPnlMinor;
        netMinor = outcome.result.netPnlMinor;
        pnlMethod = outcome.result.pnlMethod;
      }
      if (netMinor !== null && plannedRiskMinor !== null && plannedRiskMinor > 0n) {
        rMultiple = new Decimal(netMinor.toString()).div(plannedRiskMinor.toString()).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
      }

      await tx.journalTrade.create({
        data: {
          userId: user.id,
          accountId,
          symbol: row.symbol.toUpperCase(),
          instrumentCategory: row.instrumentCategory,
          direction: row.direction,
          status,
          tags: row.tags ? row.tags.split("|").map((tag: string) => tag.trim()).filter(Boolean).slice(0, 12) : [],
          entryPrice: new Decimal(row.entryPrice),
          exitPrice: row.exitPrice ? new Decimal(row.exitPrice) : null,
          stopLossPrice: row.stopLossPrice ? new Decimal(row.stopLossPrice) : null,
          takeProfitPrice: row.takeProfitPrice ? new Decimal(row.takeProfitPrice) : null,
          lotSize: row.lotSize ? new Decimal(row.lotSize) : null,
          contractSize: row.contractSize ? new Decimal(row.contractSize) : null,
          pipSize: row.pipSize ? new Decimal(row.pipSize) : null,
          accountCurrency: currency,
          plannedRiskMinor,
          grossPnlMinor: grossMinor,
          commissionMinor,
          swapMinor,
          feesMinor,
          netPnlMinor: netMinor,
          pnlMethod,
          conversionRate: row.conversionRate ? new Decimal(row.conversionRate) : null,
          rMultiple,
          openAt,
          closeAt,
          entryTimeframe: row.entryTimeframe || null,
          higherTimeframe: row.higherTimeframe || null,
          session: row.session || null,
          entryReasoning: row.entryReasoning || null,
          exitReasoning: row.exitReasoning || null,
          lessonsLearned: row.lessonsLearned || null,
        },
        select: { id: true },
      });
      imported += 1;
    }
  });

  await writeAudit({ actorId: user.id, action: "journal.import", targetType: "TradingAccount", targetId: accountId });
  return jsonResult({
    ok: true as const,
    data: {
      stage: "imported" as const,
      imported,
      duplicates,
      invalidRows: preview.preview.invalidRows.map((report) => ({ rowNumber: report.rowNumber, errors: report.errors })),
      skipped,
    },
  });
}
