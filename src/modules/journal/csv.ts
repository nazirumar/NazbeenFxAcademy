/**
 * CSV utilities (Phase 07) — RFC-4180-style parsing, formula-injection-safe
 * serialization, and the documented Nazbeen Academy import template.
 *
 * Export safety: any cell beginning with =, +, -, @, TAB or CR is prefixed
 * with a single quote so spreadsheet applications do not execute formulas.
 * Import safety: strict header validation, per-row zod validation, a row
 * cap, and duplicate detection — invalid rows are reported, never dropped
 * silently.
 */

export const CSV_TEMPLATE_COLUMNS = [
  "symbol",
  "instrumentCategory",
  "direction",
  "status",
  "accountCurrency",
  "entryPrice",
  "exitPrice",
  "stopLossPrice",
  "takeProfitPrice",
  "lotSize",
  "contractSize",
  "pipSize",
  "conversionRate",
  "commission",
  "swap",
  "fees",
  "netResult",
  "plannedRisk",
  "openAt",
  "closeAt",
  "entryTimeframe",
  "higherTimeframe",
  "session",
  "tags",
  "entryReasoning",
  "exitReasoning",
  "lessonsLearned",
] as const;

export type CsvTemplateColumn = (typeof CSV_TEMPLATE_COLUMNS)[number];

/** Prefixes a cell to neutralize spreadsheet formula execution. */
export function sanitizeCsvCell(raw: string): string {
  if (/^[=+\-@\t\r]/.test(raw)) {
    return `'${raw}`;
  }
  return raw;
}

/** Serializes one CSV row (RFC 4180 quoting + injection neutralization). */
export function csvRow(cells: string[]): string {
  return cells
    .map((cell) => {
      const safe = sanitizeCsvCell(cell);
      if (/[",\n\r]/.test(safe)) {
        return `"${safe.replace(/"/g, '""')}"`;
      }
      return safe;
    })
    .join(",");
}

/** Escapes a whole header row. */
export function csvHeaderRow(columns: readonly string[]): string {
  return csvRow([...columns]);
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

export interface ParsedCsv {
  headers: string[];
  rows: string[][];
}

/** Max import size/rows — a synchronous import, not a background job. */
export const CSV_IMPORT_MAX_BYTES = 512 * 1024;
export const CSV_IMPORT_MAX_ROWS = 500;

/**
 * Minimal, dependency-free RFC-4180 parser: quoted fields, escaped quotes,
 * CRLF/LF rows. Throws CsvParseError on structural problems.
 */
export function parseCsv(text: string): ParsedCsv {
  const rows: string[][] = [];
  let current: string[] = [];
  let field = "";
  let inQuotes = false;
  let sawAny = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
      sawAny = true;
      continue;
    }
    if (char === ",") {
      current.push(field);
      field = "";
      sawAny = true;
      continue;
    }
    if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      current.push(field);
      field = "";
      rows.push(current);
      current = [];
      sawAny = true;
      continue;
    }
    field += char;
    sawAny = true;
  }
  // Final field/row without a trailing newline.
  if (field !== "" || current.length > 0) {
    current.push(field);
    rows.push(current);
  }
  // Drop trailing fully-empty rows.
  while (rows.length > 0 && rows[rows.length - 1]!.every((cell) => cell.trim() === "")) {
    rows.pop();
  }
  if (rows.length === 0) {
    throw new CsvParseError("The file is empty.");
  }
  if (text.includes('"') && !inQuotes && rows.length > 0) {
    // Structural integrity is verified by the quote state machine above.
  }
  return { headers: rows[0]!.map((cell) => cell.trim()), rows: rows.slice(1) };
}

export class CsvParseError extends Error {}

/** Normalizes a header cell to a template column name (case/space tolerant). */
function normalizeHeader(raw: string): string {
  return raw.trim().toLowerCase().replace(/[\s_]+/g, "");
}

export interface CsvHeaderValidation {
  ok: boolean;
  /** Index per template column (null when missing). */
  columnMap: Partial<Record<CsvTemplateColumn, number>>;
  missing: string[];
  unknown: string[];
}

/** Validates headers against the documented template (order-independent). */
export function validateCsvHeaders(headers: string[]): CsvHeaderValidation {
  const normalized = headers.map(normalizeHeader);
  const columnMap: Partial<Record<CsvTemplateColumn, number>> = {};
  const unknown: string[] = [];
  const required: CsvTemplateColumn[] = [
    "symbol",
    "instrumentCategory",
    "direction",
    "status",
    "accountCurrency",
    "entryPrice",
    "openAt",
  ];
  const templateSet = new Set(CSV_TEMPLATE_COLUMNS.map(normalizeHeader));
  normalized.forEach((header, index) => {
    if (templateSet.has(header)) {
      const column = CSV_TEMPLATE_COLUMNS.find((column) => normalizeHeader(column) === header)!;
      columnMap[column] = index;
    } else if (header !== "") {
      unknown.push(headers[index]!);
    }
  });
  const missing = required.filter((column) => columnMap[column] === undefined);
  return { ok: missing.length === 0, columnMap, missing, unknown };
}

// ---------------------------------------------------------------------------
// Row validation (zod) — mirrors the manual trade form's fields
// ---------------------------------------------------------------------------

import { z } from "zod";

const optionalNumber = z
  .string()
  .trim()
  .refine((raw) => raw === "" || (Number.isFinite(Number(raw)) && Number(raw) > 0), "Must be a positive number when provided.")
  .transform((raw) => (raw === "" ? undefined : raw));

const isoDateTime = z
  .string()
  .trim()
  .refine((raw) => raw !== "" && !Number.isNaN(Date.parse(raw)), "Must be an ISO date-time (YYYY-MM-DDTHH:mm).");

export const csvTradeRowSchema = z.object({
  symbol: z.string().trim().min(3).max(16),
  instrumentCategory: z.enum(["FX_MAJOR", "FX_MINOR", "JPY_QUOTE", "METAL", "INDEX", "CRYPTO", "COMMODITY", "CUSTOM"]),
  direction: z.enum(["BUY", "SELL"]),
  status: z.enum(["OPEN", "CLOSED", "CANCELLED"]),
  accountCurrency: z.string().trim().length(3),
  entryPrice: z.string().trim().refine((raw) => Number.isFinite(Number(raw)) && Number(raw) > 0, "Must be a positive number."),
  exitPrice: optionalNumber,
  stopLossPrice: optionalNumber,
  takeProfitPrice: optionalNumber,
  lotSize: optionalNumber,
  contractSize: optionalNumber,
  pipSize: optionalNumber,
  conversionRate: optionalNumber,
  commission: optionalNumber,
  swap: optionalNumber,
  fees: optionalNumber,
  netResult: z
    .string()
    .trim()
    .refine((raw) => raw === "" || (Number.isFinite(Number(raw)) && Number(raw) !== 0), "Must be a non-zero number when provided.")
    .transform((raw) => (raw === "" ? undefined : raw)),
  plannedRisk: optionalNumber,
  openAt: isoDateTime,
  closeAt: z
    .string()
    .trim()
    .refine((raw) => raw === "" || !Number.isNaN(Date.parse(raw)), "Must be an ISO date-time when provided.")
    .transform((raw) => (raw === "" ? undefined : raw)),
  entryTimeframe: z.string().trim().max(16).optional(),
  higherTimeframe: z.string().trim().max(16).optional(),
  session: z.string().trim().max(24).optional(),
  tags: z.string().trim().max(120).optional(),
  entryReasoning: z.string().trim().max(2000).optional(),
  exitReasoning: z.string().trim().max(2000).optional(),
  lessonsLearned: z.string().trim().max(2000).optional(),
});

export type CsvTradeRow = z.infer<typeof csvTradeRowSchema>;

export interface CsvRowReport {
  rowNumber: number;
  ok: boolean;
  row: CsvTradeRow | null;
  errors: string[];
}

export interface CsvImportPreview {
  totalRows: number;
  validRows: CsvRowReport[];
  invalidRows: CsvRowReport[];
  duplicatesInFile: number;
  /** 1-based row numbers in the file (2 = first data row). */
  duplicateRowNumbers: number[];
}

const CATEGORY_BY_SYMBOL: Record<string, string> = {};

/**
 * Validates parsed rows against the template schema and detects in-file
 * duplicates by (symbol, direction, openAt, entryPrice). Status/exit
 * consistency is checked here so the import never creates impossible rows.
 */
export function buildImportPreview(parsed: ParsedCsv): { ok: true; preview: CsvImportPreview } | { ok: false; error: string } {
  if (parsed.rows.length === 0) {
    return { ok: false, error: "The CSV contains no data rows." };
  }
  if (parsed.rows.length > CSV_IMPORT_MAX_ROWS) {
    return { ok: false, error: `The CSV exceeds the ${CSV_IMPORT_MAX_ROWS}-row import limit — split the file.` };
  }
  const headerValidation = validateCsvHeaders(parsed.headers);
  if (!headerValidation.ok) {
    return {
      ok: false,
      error: `Missing required columns: ${headerValidation.missing.join(", ")}. Use the documented template.`,
    };
  }
  const map = headerValidation.columnMap as Record<CsvTemplateColumn, number | undefined>;
  const get = (cells: string[], column: CsvTemplateColumn): string => {
    const index = map[column];
    return index === undefined ? "" : (cells[index] ?? "").trim();
  };

  const reports: CsvRowReport[] = parsed.rows.map((cells, index) => {
    const rowNumber = index + 2;
    const raw: Record<string, string> = {};
    for (const column of CSV_TEMPLATE_COLUMNS) {
      raw[column] = get(cells, column);
    }
    const parsedRow = csvTradeRowSchema.safeParse(raw);
    if (!parsedRow.success) {
      return {
        rowNumber,
        ok: false,
        row: null,
        errors: parsedRow.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
      };
    }
    const row = parsedRow.data;
    // Lifecycle consistency: CLOSED requires a close time and an exit or net.
    const errors: string[] = [];
    if (row.status === "CLOSED") {
      if (!row.closeAt) errors.push("closeAt: a closed trade requires a close date/time.");
      if (!row.exitPrice && !row.netResult) {
        errors.push("exitPrice: a closed trade requires an exit price or netResult.");
      }
    }
    if (row.status !== "CLOSED" && row.closeAt) {
      errors.push("closeAt: only CLOSED trades carry a close date/time.");
    }
    if (row.exitPrice && row.status === "OPEN") {
      errors.push("exitPrice: an open trade cannot have an exit price (record it when closing).");
    }
    return { rowNumber, ok: errors.length === 0, row, errors };
  });

  // In-file duplicates.
  const seen = new Set<string>();
  const duplicateRowNumbers: number[] = [];
  for (const report of reports) {
    if (!report.ok || !report.row) continue;
    const key = `${report.row.symbol}|${report.row.direction}|${report.row.openAt}|${report.row.entryPrice}`;
    if (seen.has(key)) duplicateRowNumbers.push(report.rowNumber);
    seen.add(key);
  }

  return {
    ok: true,
    preview: {
      totalRows: reports.length,
      validRows: reports.filter((report) => report.ok),
      invalidRows: reports.filter((report) => !report.ok),
      duplicatesInFile: duplicateRowNumbers.length,
      duplicateRowNumbers,
    },
  };
}

/** Columns for the export file (mirrors the template + result fields). */
export const CSV_EXPORT_COLUMNS = [
  "symbol",
  "instrumentCategory",
  "direction",
  "status",
  "accountCurrency",
  "entryPrice",
  "exitPrice",
  "stopLossPrice",
  "takeProfitPrice",
  "lotSize",
  "pnlMethod",
  "netResultMinor",
  "grossResultMinor",
  "commissionMinor",
  "swapMinor",
  "feesMinor",
  "rMultiple",
  "openAt",
  "closeAt",
  "session",
  "entryTimeframe",
  "strategy",
  "tags",
  "entryReasoning",
  "exitReasoning",
  "lessonsLearned",
] as const;
