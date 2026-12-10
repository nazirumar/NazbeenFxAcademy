/**
 * Column mapping for CSV imports.
 *
 * Most brokers export their trade history with their own column names
 * ("Open Time", "Item", "S/ L", "Profit", …). This module maps those headers
 * onto the documented Nazbeen template, normalizes the values that differ
 * (dates, BUY/SELL wording, instrument categories, signed costs) and reports
 * every assumption it makes. It is a file-format converter only: there is no
 * broker connection, no API, and nothing is sent anywhere until the user has
 * reviewed the mapping and confirmed the import preview.
 *
 * Pure and client-safe so the browser can convert the file before upload.
 */

import { CSV_TEMPLATE_COLUMNS, type CsvTemplateColumn, type ParsedCsv } from "@/modules/journal/csv";

/** Header names (already normalized) seen in platform exports. */
const HEADER_ALIASES: Record<CsvTemplateColumn, string[]> = {
  symbol: ["symbol", "item", "instrument", "ticker", "pair", "currencypair", "market", "asset"],
  instrumentCategory: ["instrumentcategory", "category", "assetclass", "assettype", "instrumenttype"],
  direction: ["direction", "type", "side", "tradetype", "buysell", "action", "positiontype", "ordertype"],
  status: ["status", "state", "positionstatus", "trade status"],
  accountCurrency: ["accountcurrency", "currency", "depositcurrency", "account currency", "basecurrency"],
  entryPrice: ["entryprice", "openprice", "entry", "price", "open price", "entryrate"],
  exitPrice: ["exitprice", "closeprice", "close", "exit", "closingprice", "closing price", "exitrate"],
  stopLossPrice: ["stoplossprice", "sl", "stoploss", "stop loss", "stop"],
  takeProfitPrice: ["takeprofitprice", "tp", "takeprofit", "take profit", "target"],
  lotSize: ["lotsize", "size", "volume", "lots", "quantity", "qty", "volumelots", "volume in lots"],
  contractSize: ["contractsize", "contract"],
  pipSize: ["pipsize", "pip", "pipvalue"],
  conversionRate: ["conversionrate", "fxrate", "conversion"],
  commission: ["commission", "commissions", "brokerage"],
  swap: ["swap", "rollover", "financing", "interest"],
  fees: ["fees", "fee", "otherfees", "taxes"],
  netResult: ["netresult", "profit", "pnl", "pl", "netpl", "netprofit", "realizedpl", "realisedpl"],
  plannedRisk: ["plannedrisk", "risk", "riskamount"],
  openAt: ["openat", "opentime", "open time", "entrytime", "entry time", "date", "datetime", "time", "opendate"],
  closeAt: ["closeat", "closetime", "close time", "closingtime", "closing time", "exittime", "exit time", "closedate"],
  entryTimeframe: ["entrytimeframe", "timeframe", "tf"],
  higherTimeframe: ["highertimeframe", "higher timeframe", "htf"],
  session: ["session", "marketsession"],
  tags: ["tags", "tag", "labels", "label"],
  entryReasoning: ["entryreasoning", "entryreason", "notes", "note", "comment", "comments", "strategy"],
  exitReasoning: ["exitreasoning", "exitreason", "exitnotes", "exitnote"],
  lessonsLearned: ["lessonslearned", "lessons", "review", "lesson"],
};

/** Columns without which a trade cannot be reconstructed. */
export const REQUIRED_SOURCE_COLUMNS: CsvTemplateColumn[] = ["symbol", "direction", "entryPrice", "openAt"];

/** Columns that are derived when the file does not provide them. */
export const DERIVED_COLUMN_NOTES: Partial<Record<CsvTemplateColumn, string>> = {
  instrumentCategory: "inferred from the symbol",
  status: "OPEN when there is no close time, otherwise CLOSED",
  accountCurrency: "taken from the journal account's base currency",
};

export type ColumnMapping = Record<CsvTemplateColumn, number | null>;

export type DateOrder = "auto" | "day-first" | "month-first";

export interface MappingOptions {
  /** Journal account base currency used when the file has no currency column. */
  accountCurrency: string;
  /** How ambiguous numeric dates such as 05/01/2026 are read. */
  dateOrder: DateOrder;
  /**
   * MetaTrader-style exports report Profit without commission and swap, so the
   * net result is Profit + Commission + Swap. Off by default; the UI explains
   * what it does before it is enabled.
   */
  netFromComponents: boolean;
}

export interface MappedCsvResult {
  csv: string;
  rowCount: number;
  mappedColumns: number;
  unmappedSourceColumns: string[];
  /** Human-readable assumptions and skipped conversions, never errors hidden. */
  issues: string[];
}

/** Normalizes a header cell: lowercase, alphanumerics only. */
export function normalizeHeaderKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Suggests an index for each template column. Exact template headers always
 * win. Duplicate names (MetaTrader exports repeat "Time" and "Price") are
 * assigned in reading order: the first becomes the entry side, the second the
 * exit side.
 */
export function suggestMapping(headers: string[]): ColumnMapping {
  const mapping = Object.fromEntries(CSV_TEMPLATE_COLUMNS.map((column) => [column, null])) as ColumnMapping;
  const aliasToColumn = new Map<string, CsvTemplateColumn>();
  for (const column of CSV_TEMPLATE_COLUMNS) {
    for (const alias of HEADER_ALIASES[column]) {
      if (!aliasToColumn.has(alias)) aliasToColumn.set(alias, column);
    }
  }

  headers.forEach((header, index) => {
    const key = normalizeHeaderKey(header);
    if (!key) return;
    const column = aliasToColumn.get(key);
    if (!column) return;
    if (mapping[column] === null) {
      mapping[column] = index;
      return;
    }
    // Repeated header: pair it with the matching lifecycle column.
    if (column === "openAt" && mapping.closeAt === null) {
      mapping.closeAt = index;
      return;
    }
    if (column === "entryPrice" && mapping.exitPrice === null) {
      mapping.exitPrice = index;
      return;
    }
    if (column === "netResult" && mapping.exitPrice === null) {
      mapping.exitPrice = index;
    }
  });

  return mapping;
}

export function normalizeDirection(raw: string): string {
  const value = raw.trim();
  const key = value.toLowerCase();
  if (["buy", "long", "b", "bought"].includes(key) || key.startsWith("buy ")) return "BUY";
  if (["sell", "short", "s", "sold"].includes(key) || key.startsWith("sell ")) return "SELL";
  return value.toUpperCase();
}

export function normalizeStatus(raw: string, closeAtRaw: string): string {
  const value = raw.trim();
  const key = value.toLowerCase();
  if (!key) return closeAtRaw.trim() ? "CLOSED" : "OPEN";
  if (["open", "opened", "active", "running", "new"].includes(key)) return "OPEN";
  if (["closed", "close", "closed out", "completed", "done", "filled"].includes(key)) return "CLOSED";
  if (["cancelled", "canceled", "expired", "rejected", "deleted"].includes(key)) return "CANCELLED";
  return value;
}

const INSTRUMENT_CATEGORIES = new Set([
  "FX_MAJOR",
  "FX_MINOR",
  "JPY_QUOTE",
  "METAL",
  "INDEX",
  "CRYPTO",
  "COMMODITY",
  "CUSTOM",
]);

const CURRENCY_CODES = new Set([
  "USD", "EUR", "GBP", "JPY", "CHF", "CAD", "AUD", "NZD", "CNH", "CNY", "HKD", "SGD", "SEK", "NOK",
  "DKK", "MXN", "ZAR", "TRY", "PLN", "CZK", "HUF", "RUB", "INR", "BRL", "KRW", "THB", "ILS", "AED",
]);

const MAJORS = new Set(["EURUSD", "GBPUSD", "USDJPY", "USDCHF", "USDCAD", "AUDUSD", "NZDUSD"]);

/** Broker suffixes on FX symbols: EURUSD.pro, GBPJPY.raw, USDJPY.i … */
const FX_SYMBOL_SUFFIX = /^(PRO|RAW|ECN|CASH|MICRO|MINI|M|I|Z|X|S|STP)$/;

function fxPair(value: string): string | null {
  if (/^[A-Z]{6}$/.test(value)) return value;
  if (value.length > 6 && FX_SYMBOL_SUFFIX.test(value.slice(6))) return value.slice(0, 6);
  return null;
}

/**
 * Best-effort instrument category from a symbol. Explicit category columns
 * always win; this only fills the gap so imported rows are valid rather than
 * silently landing in CUSTOM.
 */
export function inferInstrumentCategory(symbol: string): string {
  const value = symbol.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!value) return "CUSTOM";
  if (/^(XAU|XAG|XPT|XPD)/.test(value)) return "METAL";
  const pair = fxPair(value);
  if (pair && CURRENCY_CODES.has(pair.slice(0, 3)) && CURRENCY_CODES.has(pair.slice(3))) {
    if (pair.endsWith("JPY")) return "JPY_QUOTE";
    return MAJORS.has(pair) ? "FX_MAJOR" : "FX_MINOR";
  }
  if (/^(BTC|ETH|XRP|LTC|SOL|DOGE|ADA|BNB|DOT|AVAX|LINK|TRX)/.test(value)) return "CRYPTO";
  if (
    /^(US30|US500|NAS100|USTEC|SPX500|GER40|DE40|UK100|JP225|HK50|FRA40|AUS200|EU50|SWI20)$/.test(value)
  ) {
    return "INDEX";
  }
  if (/^(WTI|USOIL|UKOIL|BRENT|NATGAS|XNG|COPPER|COCOA|COFFEE|SUGAR|CORN|WHEAT)$/.test(value)) {
    return "COMMODITY";
  }
  return "CUSTOM";
}

export function normalizeCategory(raw: string, symbol: string): string {
  const value = raw.trim().toUpperCase();
  if (INSTRUMENT_CATEGORIES.has(value)) return value;
  return inferInstrumentCategory(symbol);
}

/**
 * Converts numeric cells: removes thousands separators and spaces, keeps the
 * sign, turns accounting parentheses into a minus. Anything unrecognisable is
 * returned untouched so the import validator reports it instead of silently
 * writing zero.
 */
export function normalizeNumber(raw: string): string {
  let value = raw.trim();
  if (!value) return "";
  let negative = false;
  if (value.startsWith("(") && value.endsWith(")")) {
    negative = true;
    value = value.slice(1, -1);
  }
  value = value.replace(/[\s\u00a0]/g, "").replace(/,/g, "");
  if (value.startsWith("+")) value = value.slice(1);
  if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return raw.trim();
  if (negative && !value.startsWith("-")) value = `-${value}`;
  return value;
}

function pad(value: string | number): string {
  return String(value).padStart(2, "0");
}

export interface NormalizedDateTime {
  value: string;
  /** True when a slash date could be either day-first or month-first. */
  ambiguous: boolean;
  /** True when the cell could not be recognised as a date. */
  unparsed: boolean;
}

/**
 * Normalizes the date shapes brokers actually emit to `YYYY-MM-DDTHH:mm`.
 * Recognised: ISO, `YYYY.MM.DD`, `DD/MM/YYYY`, `MM/DD/YYYY` and their dash
 * variants. Unrecognised values are returned untouched so validation reports
 * them; dates are never guessed silently past the caller-visible ambiguity
 * flag.
 */
export function normalizeDateTime(raw: string, order: DateOrder): NormalizedDateTime {
  const original = raw.trim();
  if (!original) return { value: "", ambiguous: false, unparsed: false };
  const value = original.replace(/\s+/g, " ");

  let match = value.match(
    /^(\d{4})[-.](\d{1,2})[-.](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z)?)?$/,
  );
  if (match) {
    const [, year, month, day, hour, minute] = match;
    if (!isValidDate(+year!, +month!, +day!)) return { value: original, ambiguous: false, unparsed: true };
    return { value: `${year}-${pad(month!)}-${pad(day!)}T${pad(hour ?? "0")}:${pad(minute ?? "0")}`, ambiguous: false, unparsed: false };
  }

  match = value.match(
    /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::\d{2})?)?$/,
  );
  if (match) {
    const first = +match[1]!;
    const second = +match[2]!;
    const year = match[3]!;
    const hour = match[4];
    const minute = match[5];
    let day: number;
    let month: number;
    let ambiguous = false;

    if (order === "month-first") {
      month = first;
      day = second;
    } else if (order === "day-first") {
      day = first;
      month = second;
    } else if (first > 12 && second <= 12) {
      day = first;
      month = second;
    } else if (second > 12 && first <= 12) {
      month = first;
      day = second;
    } else {
      // Truly ambiguous: day-first is the common convention outside the US and
      // the caller surfaces a note so the choice is never invisible.
      day = first;
      month = second;
      ambiguous = first !== second;
    }

    if (!isValidDate(+year, month, day) || (hour !== undefined && +hour > 23) || (minute !== undefined && +minute > 59)) {
      return { value: original, ambiguous: false, unparsed: true };
    }
    return {
      value: `${year}-${pad(month)}-${pad(day)}T${pad(hour ?? "0")}:${pad(minute ?? "0")}`,
      ambiguous,
      unparsed: false,
    };
  }

  return { value: original, ambiguous: false, unparsed: true };
}

function isValidDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const NUMERIC_COLUMNS = new Set<CsvTemplateColumn>([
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
]);

/** Commission/swap/fees are stored as positive costs by the journal. */
const COST_COLUMNS = new Set<CsvTemplateColumn>(["commission", "swap", "fees"]);

const NULL_MAPPING: ColumnMapping = Object.fromEntries(
  CSV_TEMPLATE_COLUMNS.map((column) => [column, null]),
) as ColumnMapping;

/**
 * Converts a parsed broker file into the documented template using the given
 * mapping. The output always contains every template column so the existing
 * server validation and preview stay the single source of truth.
 */
export function buildMappedCsv(
  parsed: ParsedCsv,
  mapping: ColumnMapping,
  options: MappingOptions,
): MappedCsvResult {
  const safeMapping = { ...NULL_MAPPING, ...mapping };
  const issues: string[] = [];
  let sawAmbiguousDate = false;
  let sawUnparsedDate = false;

  const columnValue = (cells: string[], column: CsvTemplateColumn): string => {
    const index = safeMapping[column];
    return index === null ? "" : (cells[index] ?? "").trim();
  };

  const rows: string[] = [CSV_TEMPLATE_COLUMNS.join(",")];

  for (const cells of parsed.rows) {
    const row: Record<CsvTemplateColumn, string> = Object.fromEntries(
      CSV_TEMPLATE_COLUMNS.map((column) => [column, ""]),
    ) as Record<CsvTemplateColumn, string>;

    for (const column of CSV_TEMPLATE_COLUMNS) {
      const raw = columnValue(cells, column);
      if (NUMERIC_COLUMNS.has(column)) {
        row[column] = normalizeNumber(raw);
      } else {
        row[column] = raw;
      }
    }

    row.symbol = row.symbol.toUpperCase();
    row.direction = normalizeDirection(row.direction);
    row.status = normalizeStatus(row.status, row.closeAt);
    row.instrumentCategory = normalizeCategory(row.instrumentCategory, row.symbol);
    row.accountCurrency = (row.accountCurrency || options.accountCurrency).toUpperCase();

    for (const column of ["openAt", "closeAt"] as const) {
      const normalized = normalizeDateTime(row[column], options.dateOrder);
      if (normalized.ambiguous) sawAmbiguousDate = true;
      if (normalized.unparsed) sawUnparsedDate = true;
      row[column] = normalized.value;
    }

    if (row.tags) {
      row.tags = row.tags
        .split(/[;,|]/)
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 12)
        .join("|");
    }

    for (const column of COST_COLUMNS) {
      if (row[column].startsWith("-")) row[column] = row[column].slice(1);
    }

    if (options.netFromComponents) {
      const profit = row.netResult ? Number(normalizeNumber(columnValue(cells, "netResult"))) : NaN;
      if (Number.isFinite(profit)) {
        const commission = Number(normalizeNumber(columnValue(cells, "commission")) || "0");
        const swap = Number(normalizeNumber(columnValue(cells, "swap")) || "0");
        const net = profit + (Number.isFinite(commission) ? commission : 0) + (Number.isFinite(swap) ? swap : 0);
        // A zero net is written as empty: the template allows either a non-zero
        // manual result or a result computed from exit price and costs.
        row.netResult = Number.isFinite(net) && net !== 0 ? String(Number(net.toFixed(8))) : "";
      }
    }

    rows.push(
      CSV_TEMPLATE_COLUMNS.map((column) => {
        const value = row[column];
        if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
        return value;
      }).join(","),
    );
  }

  if (sawAmbiguousDate) {
    issues.push(
      "Some dates such as 05/01/2026 were read day-first (5 January). Choose month-first if your export is US-style.",
    );
  }
  if (sawUnparsedDate) {
    issues.push("Some date/time cells were not recognised; those rows will be rejected by the preview instead of being guessed.");
  }
  if (options.netFromComponents) {
    issues.push("Net result = Profit + Commission + Swap for every row where those columns exist.");
  }

  const usedIndexes = new Set(Object.values(safeMapping).filter((index): index is number => index !== null));
  const unmappedSourceColumns = parsed.headers.filter((_, index) => !usedIndexes.has(index));

  return {
    csv: `${rows.join("\r\n")}\r\n`,
    rowCount: parsed.rows.length,
    mappedColumns: usedIndexes.size,
    unmappedSourceColumns,
    issues,
  };
}
