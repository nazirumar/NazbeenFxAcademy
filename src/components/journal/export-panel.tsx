"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Lock } from "lucide-react";

/**
 * Export controls — the actual download hits /api/journal/export, which
 * re-checks the entitlement server-side. The locked panel only previews
 * that restriction; it is never the enforcement.
 */
export function ExportPanel({
  accounts,
  entitled,
  templateColumns,
}: {
  accounts: { id: string; name: string }[];
  entitled: boolean;
  templateColumns: string[];
}) {
  if (!entitled) {
    return (
      <div className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
        <p className="flex items-center gap-2 font-medium">
          <Lock className="size-4" aria-hidden="true" /> CSV export &amp; import are part of the Pro plan
        </p>
        <p className="mt-1 text-sm">
          Upgrade in <Link href="/dashboard/billing" className="underline">Billing</Link> to export your journal and import from the Nazbeen Academy template.
        </p>
      </div>
    );
  }
  return (
    <form action="/api/journal/export" method="get" className="flex flex-wrap items-end gap-3">
      <Field>
        <FieldLabel htmlFor="exp-account">Account (optional)</FieldLabel>
        <select id="exp-account" name="accountId" className="h-9 rounded-md border border-border bg-background px-2 text-sm" defaultValue="">
          <option value="">All accounts</option>
          {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
        </select>
      </Field>
      <Field>
        <FieldLabel htmlFor="exp-status">Status</FieldLabel>
        <select id="exp-status" name="status" className="h-9 rounded-md border border-border bg-background px-2 text-sm" defaultValue="">
          <option value="">All</option>
          <option value="OPEN">OPEN</option>
          <option value="CLOSED">CLOSED</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>
      </Field>
      <Field>
        <FieldLabel htmlFor="exp-from">From (close date)</FieldLabel>
        <input id="exp-from" name="from" type="date" className="h-9 rounded-md border border-border bg-background px-2 text-sm" />
      </Field>
      <Field>
        <FieldLabel htmlFor="exp-to">To</FieldLabel>
        <input id="exp-to" name="to" type="date" className="h-9 rounded-md border border-border bg-background px-2 text-sm" />
      </Field>
      <Button type="submit" size="sm">Download CSV</Button>
      <details className="w-full">
        <summary className="cursor-pointer text-xs text-muted-foreground">Import template columns</summary>
        <p className="mt-2 text-xs text-muted-foreground">{templateColumns.join(", ")}</p>
      </details>
    </form>
  );
}
