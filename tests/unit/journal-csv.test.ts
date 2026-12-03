import { describe, expect, it } from "vitest";
import {
  buildImportPreview,
  CSV_EXPORT_COLUMNS,
  CSV_TEMPLATE_COLUMNS,
  csvHeaderRow,
  csvRow,
  parseCsv,
  sanitizeCsvCell,
  validateCsvHeaders,
} from "@/modules/journal/csv";

const TEMPLATE_HEADER = csvHeaderRow([...CSV_TEMPLATE_COLUMNS]);

function row(cells: string[]): string {
  return csvRow(cells);
}

function templateRow(overrides: Partial<Record<string, string>> = {}): string {
  const values: Record<string, string> = {
    symbol: "EURUSD",
    instrumentCategory: "FX_MAJOR",
    direction: "BUY",
    status: "CLOSED",
    accountCurrency: "USD",
    entryPrice: "1.1000",
    exitPrice: "1.1100",
    stopLossPrice: "1.0950",
    takeProfitPrice: "1.1200",
    lotSize: "1",
    contractSize: "",
    pipSize: "",
    conversionRate: "",
    commission: "7",
    swap: "1.2",
    fees: "0.3",
    netResult: "",
    plannedRisk: "500",
    openAt: "2026-03-10T09:00",
    closeAt: "2026-03-10T15:30",
    entryTimeframe: "M15",
    higherTimeframe: "H1",
    session: "LONDON",
    tags: "sweep,fvg",
    entryReasoning: "Liquidity sweep + MSS",
    exitReasoning: "Target hit",
    lessonsLearned: "Wait for confirmation",
    ...overrides,
  };
  return csvRow([...CSV_TEMPLATE_COLUMNS].map((column) => values[column] ?? ""));
}

describe("CSV export safety", () => {
  it("neutralizes formula-triggering leading characters", () => {
    expect(sanitizeCsvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(sanitizeCsvCell("+cmd")).toBe("'+cmd");
    expect(sanitizeCsvCell("-2")).toBe("'-2");
    expect(sanitizeCsvCell("@cmd")).toBe("'@cmd");
    expect(sanitizeCsvCell("\tTAB")).toBe("'\tTAB");
    expect(sanitizeCsvCell("EURUSD")).toBe("EURUSD");
  });

  it("quotes cells containing separators and escapes inner quotes", () => {
    expect(csvRow(["a", 'say "hi", ok', "c"])).toBe('a,"say ""hi"", ok",c');
    expect(csvRow(["line\nbreak", "b"])).toBe('"line\nbreak",b');
  });

  it("exports with the documented columns", () => {
    expect(CSV_EXPORT_COLUMNS[0]).toBe("symbol");
    expect(CSV_EXPORT_COLUMNS).toContain("netResultMinor");
    expect(CSV_EXPORT_COLUMNS).toContain("rMultiple");
  });
});

describe("CSV parsing", () => {
  it("parses quoted fields, escaped quotes and CRLF", () => {
    const parsed = parseCsv('a,b,c\r\n"1,2","he said ""ok""",3\n4,5,6');
    expect(parsed.headers).toEqual(["a", "b", "c"]);
    expect(parsed.rows[0]).toEqual(["1,2", 'he said "ok"', "3"]);
    expect(parsed.rows[1]).toEqual(["4", "5", "6"]);
  });

  it("drops trailing empty rows and rejects an empty file", () => {
    const parsed = parseCsv("h1,h2\n1,2\n\n\n");
    expect(parsed.rows.length).toBe(1);
    expect(() => parseCsv("\n\n")).toThrow(/empty/);
  });
});

describe("CSV import validation", () => {
  it("validates template headers order-independently and reports unknown columns", () => {
    const validation = validateCsvHeaders([...CSV_TEMPLATE_COLUMNS]);
    expect(validation.ok).toBe(true);
    const reordered = [...CSV_TEMPLATE_COLUMNS].reverse();
    expect(validateCsvHeaders(reordered).ok).toBe(true);
    const missing = validateCsvHeaders(["symbol", "direction", "entryPrice", "status"]);
    expect(missing.ok).toBe(false);
    expect(missing.missing).toContain("accountCurrency");
    const unknown = validateCsvHeaders([...CSV_TEMPLATE_COLUMNS, "mysteryColumn"]);
    expect(unknown.unknown).toEqual(["mysteryColumn"]);
  });

  it("accepts a fully valid template row", () => {
    const parsed = parseCsv(`${TEMPLATE_HEADER}\n${templateRow()}`);
    const outcome = buildImportPreview(parsed);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.preview.totalRows).toBe(1);
    expect(outcome.preview.validRows.length).toBe(1);
    expect(outcome.preview.invalidRows.length).toBe(0);
  });

  it("flags invalid rows with per-field errors instead of dropping them", () => {
    const bad = templateRow({ symbol: "X", entryPrice: "-5", direction: "LONG" });
    const parsed = parseCsv(`${TEMPLATE_HEADER}\n${bad}`);
    const outcome = buildImportPreview(parsed);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.preview.invalidRows.length).toBe(1);
    expect(outcome.preview.invalidRows[0]!.errors.join(" ")).toMatch(/symbol|entryPrice|direction/);
    expect(outcome.preview.validRows.length).toBe(0);
  });

  it("enforces lifecycle consistency: CLOSED needs close+exit-or-net; OPEN must not carry exits", () => {
    const closedNoExit = templateRow({ exitPrice: "", closeAt: "" });
    const openWithExit = templateRow({ status: "OPEN" });
    const parsed = parseCsv(`${TEMPLATE_HEADER}\n${closedNoExit}\n${openWithExit}`);
    const outcome = buildImportPreview(parsed);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.preview.invalidRows.length).toBe(2);
    expect(outcome.preview.invalidRows[0]!.errors.join(" ")).toMatch(/close date|exit price/);
    expect(outcome.preview.invalidRows[1]!.errors.join(" ")).toMatch(/open trade cannot have an exit/);
  });

  it("rejects a CANCELLED row carrying a close date", () => {
    const cancelled = templateRow({ status: "CANCELLED" });
    const parsed = parseCsv(`${TEMPLATE_HEADER}\n${cancelled}`);
    const outcome = buildImportPreview(parsed);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.preview.invalidRows.length).toBe(1);
  });

  it("detects in-file duplicates by symbol+direction+openAt+entry", () => {
    const sameRow = templateRow();
    const parsed = parseCsv(`${TEMPLATE_HEADER}\n${sameRow}\n${sameRow}`);
    const outcome = buildImportPreview(parsed);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.preview.duplicatesInFile).toBe(1);
    expect(outcome.preview.duplicateRowNumbers).toEqual([3]);
  });

  it("rejects files without required headers", () => {
    const outcome = buildImportPreview({ headers: ["foo", "bar"], rows: [["1", "2"]] });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toContain("Missing required columns");
  });

  it("rejects files with no data rows", () => {
    const outcome = buildImportPreview({ headers: [...CSV_TEMPLATE_COLUMNS], rows: [] });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toMatch(/no data rows/);
  });

  it("rejects imports beyond the row cap", () => {
    const rows = Array.from({ length: 501 }, () => ["row"]);
    const outcome = buildImportPreview({ headers: [...CSV_TEMPLATE_COLUMNS], rows });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toContain("500-row import limit");
  });

  it("supports manual netResult rows (MANUAL_ENTRY method)", () => {
    const manual = templateRow({ exitPrice: "", netResult: "250.50" });
    const parsed = parseCsv(`${TEMPLATE_HEADER}\n${manual}`);
    const outcome = buildImportPreview(parsed);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.preview.validRows.length).toBe(1);
    expect(outcome.preview.validRows[0]!.row?.netResult).toBe("250.50");
  });
});
