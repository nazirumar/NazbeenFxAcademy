"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { CSV_TEMPLATE_COLUMNS, parseCsv, CsvParseError } from "@/modules/journal/csv";
import {
  buildMappedCsv,
  DERIVED_COLUMN_NOTES,
  REQUIRED_SOURCE_COLUMNS,
  suggestMapping,
  type ColumnMapping,
  type DateOrder,
} from "@/modules/journal/csv-mapping";

interface PreviewReport {
  stage: "preview";
  totalRows: number;
  validRows: { rowNumber: number }[];
  invalidRows: { rowNumber: number; errors: string[] }[];
  duplicatesInFile: number;
  duplicateRowNumbers: number[];
}

interface ImportReport {
  stage: "imported";
  imported: number;
  duplicates: number;
  invalidRows: { rowNumber: number; errors: string[] }[];
  skipped: string[];
}

interface ParsedFile {
  headers: string[];
  rows: string[][];
  mapping: ColumnMapping;
}

interface CsvImportProps {
  accounts: { id: string; name: string; baseCurrency?: string }[];
}

const COLUMN_LABELS: Record<string, string> = {
  symbol: "Symbol",
  instrumentCategory: "Instrument category",
  direction: "Direction",
  status: "Status",
  accountCurrency: "Account currency",
  entryPrice: "Entry price",
  exitPrice: "Exit price",
  stopLossPrice: "Stop loss",
  takeProfitPrice: "Take profit",
  lotSize: "Lot size",
  contractSize: "Contract size",
  pipSize: "Pip size",
  conversionRate: "Conversion rate",
  commission: "Commission",
  swap: "Swap",
  fees: "Fees",
  netResult: "Net result",
  plannedRisk: "Planned risk",
  openAt: "Open time",
  closeAt: "Close time",
  entryTimeframe: "Entry timeframe",
  higherTimeframe: "Higher timeframe",
  session: "Session",
  tags: "Tags",
  entryReasoning: "Entry reasoning",
  exitReasoning: "Exit reasoning",
  lessonsLearned: "Lessons learned",
};

const REQUIRED = new Set<string>(REQUIRED_SOURCE_COLUMNS);
const OPTIONAL_COLUMNS = CSV_TEMPLATE_COLUMNS.filter((column) => !REQUIRED.has(column));

/**
 * CSV import flow (Pro feature): choose account + file, review the column
 * mapping, preview with an explicit per-row report, then confirm.
 *
 * The mapping step exists because most platforms export their own headers.
 * It only converts the file — there is no broker connection. Invalid rows are
 * listed, never dropped silently; duplicates are detected against the journal
 * and in-file.
 */
export function CsvImport({ accounts }: CsvImportProps) {
  const [file, setFile] = useState<File | null>(null);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [parsed, setParsed] = useState<ParsedFile | null>(null);
  const [dateOrder, setDateOrder] = useState<DateOrder>("auto");
  const [netFromComponents, setNetFromComponents] = useState(false);
  const [mappedCsv, setMappedCsv] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewReport | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [busy, setBusy] = useState(false);

  const account = accounts.find((item) => item.id === accountId);
  const accountCurrency = account?.baseCurrency ?? "USD";

  const resetResults = () => {
    setMappedCsv(null);
    setPreview(null);
    setReport(null);
  };

  const onFileChange = async (next: File | null) => {
    setFile(next);
    setParsed(null);
    resetResults();
    if (!next) return;
    try {
      const text = (await next.text()).replace(/^\uFEFF/, "");
      const result = parseCsv(text);
      setParsed({ headers: result.headers, rows: result.rows, mapping: suggestMapping(result.headers) });
    } catch (error) {
      toast.error(error instanceof CsvParseError ? error.message : "The file could not be parsed as CSV.");
    }
  };

  const updateMapping = (column: (typeof CSV_TEMPLATE_COLUMNS)[number], value: string) => {
    setParsed((current) =>
      current
        ? { ...current, mapping: { ...current.mapping, [column]: value === "" ? null : Number(value) } }
        : current,
    );
    resetResults();
  };

  const missingRequired = parsed
    ? REQUIRED_SOURCE_COLUMNS.filter((column) => parsed.mapping[column] === null)
    : [];

  const buildOptions = () => ({ accountCurrency, dateOrder, netFromComponents });

  const post = async (mode: "preview" | "confirm", csvText: string) => {
    if (!file || !accountId) {
      toast.error("Choose an account and a CSV file first.");
      return;
    }
    setBusy(true);
    try {
      const baseName = file.name.replace(/\.csv$/i, "");
      const body = new FormData();
      body.set("file", new File([csvText], `${baseName}-nazbeen.csv`, { type: "text/csv" }));
      body.set("accountId", accountId);
      body.set("mode", mode);
      const response = await fetch("/api/journal/import", { method: "POST", body });
      const result = (await response.json()) as {
        ok: boolean;
        data?: PreviewReport | ImportReport;
        error?: { message: string };
      };
      if (!result.ok) {
        toast.error(result.error?.message ?? "The import failed.");
        return;
      }
      const data = result.data;
      if (data && data.stage === "preview") {
        setMappedCsv(csvText);
        setPreview(data as PreviewReport);
      } else if (data) {
        const imported = data as ImportReport;
        setReport(imported);
        setPreview(null);
        setMappedCsv(null);
        toast.success(`Imported ${imported.imported} trade(s).`);
      }
    } finally {
      setBusy(false);
    }
  };

  const previewImport = () => {
    if (!parsed) {
      toast.error("Choose a CSV file first.");
      return;
    }
    if (missingRequired.length > 0) {
      toast.error(`Map these columns before previewing: ${missingRequired.join(", ")}.`);
      return;
    }
    const mapped = buildMappedCsv(parsed, parsed.mapping, buildOptions());
    if (mapped.rowCount === 0) {
      toast.error("The file has headers but no data rows.");
      return;
    }
    if (mapped.issues.length > 0) {
      for (const issue of mapped.issues) toast.info(issue);
    }
    void post("preview", mapped.csv);
  };

  return (
    <Card>
      <CardContent className="space-y-4 p-6">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <Field>
            <FieldLabel htmlFor="import-account">Import into account</FieldLabel>
            <select
              id="import-account"
              value={accountId}
              onChange={(event) => {
                setAccountId(event.target.value);
                resetResults();
              }}
              className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
            >
              {accounts.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
          </Field>
          <Field>
            <FieldLabel htmlFor="import-file">
              CSV file (Nazbeen template or a broker export — max 500 rows / 512 KB)
            </FieldLabel>
            <input
              id="import-file"
              type="file"
              accept=".csv,text/csv"
              onChange={(event) => void onFileChange(event.target.files?.[0] ?? null)}
              className="text-sm text-muted-foreground"
            />
          </Field>
        </div>

        {parsed ? (
          <div className="space-y-4 rounded-lg border border-border p-4">
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">
                Column mapping — {parsed.rows.length} data row(s), {parsed.headers.length} source column(s)
              </p>
              <p className="text-xs text-muted-foreground">
                Detected automatically from header names. Review it before previewing; nothing is imported until
                you confirm. This converts the file only — no broker account is connected.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {REQUIRED_SOURCE_COLUMNS.map((column) => {
                const index = parsed.mapping[column];
                return (
                  <Field key={column}>
                    <FieldLabel htmlFor={`map-${column}`}>
                      {COLUMN_LABELS[column]} <span className="text-destructive">*</span>
                    </FieldLabel>
                    <select
                      id={`map-${column}`}
                      value={index === null ? "" : String(index)}
                      onChange={(event) => updateMapping(column, event.target.value)}
                      className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
                    >
                      <option value="">Not mapped</option>
                      {parsed.headers.map((header, headerIndex) => (
                        <option key={`${header}-${headerIndex}`} value={headerIndex}>
                          {header || `Column ${headerIndex + 1}`}
                        </option>
                      ))}
                    </select>
                  </Field>
                );
              })}
            </div>

            {missingRequired.length > 0 ? (
              <p className="text-xs text-destructive">
                Required columns are not mapped yet: {missingRequired.map((column) => COLUMN_LABELS[column]).join(", ")}.
              </p>
            ) : null}

            <details className="rounded-md border border-border/70 p-3">
              <summary className="cursor-pointer text-xs font-medium text-foreground">
                Adjust the remaining {OPTIONAL_COLUMNS.length} columns
              </summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {OPTIONAL_COLUMNS.map((column) => {
                  const index = parsed.mapping[column];
                  return (
                    <Field key={column}>
                      <FieldLabel htmlFor={`map-${column}`}>{COLUMN_LABELS[column]}</FieldLabel>
                      <select
                        id={`map-${column}`}
                        value={index === null ? "" : String(index)}
                        onChange={(event) => updateMapping(column, event.target.value)}
                        className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
                      >
                        <option value="">
                          {DERIVED_COLUMN_NOTES[column] ? `Derived — ${DERIVED_COLUMN_NOTES[column]}` : "Not mapped"}
                        </option>
                        {parsed.headers.map((header, headerIndex) => (
                          <option key={`${header}-${headerIndex}`} value={headerIndex}>
                            {header || `Column ${headerIndex + 1}`}
                          </option>
                        ))}
                      </select>
                    </Field>
                  );
                })}
              </div>
            </details>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="date-order">Date order for numeric dates</FieldLabel>
                <select
                  id="date-order"
                  value={dateOrder}
                  onChange={(event) => {
                    setDateOrder(event.target.value as DateOrder);
                    resetResults();
                  }}
                  className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
                >
                  <option value="auto">Auto — ISO/YYYY.MM.DD, ambiguous dates read day-first</option>
                  <option value="day-first">Day first (DD/MM/YYYY)</option>
                  <option value="month-first">Month first (MM/DD/YYYY)</option>
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="net-components">Net result source</FieldLabel>
                <div className="rounded-md border border-border bg-background p-2">
                  <label htmlFor="net-components" className="flex items-start gap-2 text-xs text-muted-foreground">
                    <input
                      id="net-components"
                      type="checkbox"
                      checked={netFromComponents}
                      disabled={parsed.mapping.netResult === null}
                      onChange={(event) => {
                        setNetFromComponents(event.target.checked);
                        resetResults();
                      }}
                      className="mt-0.5"
                    />
                    <span>
                      MetaTrader-style export: Profit excludes commission and swap, so net = Profit + Commission +
                      Swap. Leave off when your file already contains the final net result.
                      {parsed.mapping.netResult === null ? " Map a net result / profit column first." : ""}
                    </span>
                  </label>
                </div>
              </Field>
            </div>

            {parsed.rows.length === 0 ? (
              <p className="text-xs text-destructive">The file has headers but no data rows.</p>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || !parsed || missingRequired.length > 0}
            onClick={previewImport}
          >
            Preview import
          </Button>
          {preview && mappedCsv ? (
            <Button type="button" size="sm" disabled={busy} onClick={() => void post("confirm", mappedCsv)}>
              Confirm import ({preview.validRows.length} valid rows)
            </Button>
          ) : null}
        </div>

        {preview ? (
          <div className="space-y-2 rounded-lg border border-border p-4 text-sm">
            <p className="font-medium text-foreground">Preview — {preview.totalRows} row(s) parsed</p>
            <p className="text-muted-foreground">
              {preview.validRows.length} valid · {preview.invalidRows.length} invalid · {preview.duplicatesInFile} duplicate(s) inside the file
            </p>
            {preview.invalidRows.length > 0 ? (
              <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-destructive">
                {preview.invalidRows.map((row) => (
                  <li key={row.rowNumber}>Row {row.rowNumber}: {row.errors.join("; ")}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {report ? (
          <div className="space-y-2 rounded-lg border border-border p-4 text-sm">
            <p className="font-medium text-foreground">Import report — {report.imported} imported, {report.duplicates} duplicate(s) skipped</p>
            {report.invalidRows.length > 0 ? (
              <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-destructive">
                {report.invalidRows.map((row) => (
                  <li key={row.rowNumber}>Row {row.rowNumber} (invalid, NOT imported): {row.errors.join("; ")}</li>
                ))}
              </ul>
            ) : null}
            {report.skipped.length > 0 ? (
              <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-muted-foreground">
                {report.skipped.map((line) => <li key={line}>{line}</li>)}
              </ul>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
