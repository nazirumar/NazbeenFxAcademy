"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";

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

/**
 * CSV import flow (Pro feature): choose account + file → preview with an
 * explicit per-row report → confirm. Invalid rows are listed, never dropped
 * silently; duplicates are detected against the journal and in-file.
 */
export function CsvImport({ accounts }: { accounts: { id: string; name: string }[] }) {
  const [file, setFile] = useState<File | null>(null);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [preview, setPreview] = useState<PreviewReport | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [busy, setBusy] = useState(false);

  const post = async (mode: "preview" | "confirm") => {
    if (!file || !accountId) {
      toast.error("Choose an account and a CSV file first.");
      return;
    }
    setBusy(true);
    try {
      const body = new FormData();
      body.set("file", file);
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
      if (data && data.stage === "preview") setPreview(data as PreviewReport);
      else if (data) {
        const imported = data as ImportReport;
        setReport(imported);
        setPreview(null);
        toast.success(`Imported ${imported.imported} trade(s).`);
      }
    } finally {
      setBusy(false);
    }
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
              onChange={(event) => setAccountId(event.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
            >
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>{account.name}</option>
              ))}
            </select>
          </Field>
          <Field>
            <FieldLabel htmlFor="import-file">CSV file (documented template, max 500 rows / 512 KB)</FieldLabel>
            <input
              id="import-file"
              type="file"
              accept=".csv,text/csv"
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setPreview(null);
                setReport(null);
              }}
              className="text-sm text-muted-foreground"
            />
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" disabled={busy || !file} onClick={() => void post("preview")}>
            Preview import
          </Button>
          {preview ? (
            <Button type="button" size="sm" disabled={busy} onClick={() => void post("confirm")}>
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
