#!/usr/bin/env node
/**
 * Phase 15 — portable logical database backup (no pg_dump required).
 *
 * Dumps every public table to JSONL files plus a manifest with row counts and
 * per-table checksums. Restores are verified by scripts/verify-restore.mjs.
 *
 * Usage: node scripts/backup-db.mjs <output-directory>
 * Reads DATABASE_URL from the environment (.env is loaded when present).
 *
 * The production-grade alternative is pg_dump; see docs/backup-strategy.md.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";

const outDir = resolve(process.argv[2] ?? "./backups");
mkdirSync(outDir, { recursive: true });

const db = new PrismaClient();

function quoteIdent(name) {
  return `"${name.replaceAll('"', '""')}"`;
}

async function main() {
  // pk column (assumes conventional id pk or first unique column) and FK
  // topology for restore ordering.
  const tables = (
    await db.$queryRawUnsafe(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
         AND table_name <> '_prisma_migrations' ORDER BY table_name`,
    )
  ).map((row) => row.table_name);

  const manifest = { created_at: new Date().toISOString(), source: "DATABASE_URL (redacted)", tables: {} };
  let totalRows = 0;

  for (const table of tables) {
    const columnRows = (
      await db.$queryRawUnsafe(
        `SELECT column_name, data_type FROM information_schema.columns
         WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position`,
        table,
      )
    );
    const columns = columnRows.map((c) => c.column_name);
    const jsonColumns = new Set(columnRows.filter((c) => c.data_type === "json" || c.data_type === "jsonb").map((c) => c.column_name));
        const pkColumn = columns.includes("id") ? "id" : columns[0];
    const rows = await db.$queryRawUnsafe(
      `SELECT ${columns.map(quoteIdent).join(", ")} FROM ${quoteIdent(table)} ORDER BY ${quoteIdent(pkColumn)}`,
    );
    const lines = rows.map((row) => JSON.stringify(row, (_, value) => (typeof value === "bigint" ? value.toString() : value)));
    const checksum = createHash("sha256").update(lines.join("\n")).digest("hex");
    writeFileSync(resolve(outDir, `${table}.jsonl`), lines.join("\n") + (lines.length ? "\n" : ""));
    manifest.tables[table] = { rows: rows.length, columns, jsonColumns: [...jsonColumns], sha256: checksum };
    totalRows += rows.length;
    console.log(`backed up ${table}: ${rows.length} row(s)`);
  }

  writeFileSync(resolve(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log(`backup complete: ${tables.length} table(s), ${totalRows} row(s) -> ${outDir}`);
  await db.$disconnect();
}

main().catch((error) => {
  console.error("backup failed:", String(error).slice(0, 400));
  process.exit(1);
});
