#!/usr/bin/env node
/**
 * Phase 15 — backup restoration verification.
 *
 * Restores a JSONL backup (from backup-db.mjs) into an ISOLATED database
 * whose schema is first rebuilt from the migration chain, then compares
 * per-table row counts and checksums against the backup manifest.
 *
 * Usage: node scripts/verify-restore.mjs <backup-directory> <target-database-url>
 * Exits non-zero on any mismatch — a backup is only "verified" when this
 * script has passed against it.
 */
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve, basename } from "node:path";
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

const [backupDirArg, targetUrl] = process.argv.slice(2);
if (!backupDirArg || !targetUrl) {
  console.error("usage: node scripts/verify-restore.mjs <backup-dir> <target-database-url>");
  process.exit(2);
}
const backupDir = resolve(backupDirArg);
const manifest = JSON.parse(readFileSync(resolve(backupDir, "manifest.json"), "utf8"));

function quoteIdent(name) {
  return `"${name.replaceAll('"', '""')}"`;
}

async function main() {
  // 1. Rebuild the schema from the migration chain (portability proof).
  console.log("applying migrations to the isolated restore target…");
  execFileSync("./node_modules/.bin/prisma", ["migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: targetUrl },
    stdio: ["ignore", "ignore", "inherit"],
  });

  const db = new PrismaClient({ datasources: { db: { url: targetUrl } } });

  // Column type map for explicit casts ($executeRawUnsafe parameters are text).
  const columnTypes = new Map();
  const typeRows = await db.$queryRawUnsafe(
    `SELECT table_name, column_name, data_type, udt_name FROM information_schema.columns WHERE table_schema = 'public'`,
  );
  const udtNames = new Map();
  for (const row of typeRows) {
    columnTypes.set(`${row.table_name}.${row.column_name}`, row.data_type);
    udtNames.set(`${row.table_name}.${row.column_name}`, row.udt_name);
  }
  const CASTS = {
    "timestamp without time zone": "::timestamp",
    "timestamp with time zone": "::timestamptz",
    date: "::date",
    "double precision": "::float8",
    "character varying": "",
    text: "",
  };
  const castFor = (table, column, dataType) => {
    const known = CASTS[dataType];
    if (known !== undefined) return known;
    switch (dataType) {
      case "bigint": return "::bigint";
      case "integer": return "::int";
      case "smallint": return "::smallint";
      case "boolean": return "::boolean";
      case "json": return "::json";
      case "jsonb": return "::jsonb";
      case "numeric": return "::numeric";
      case "uuid": return "::uuid";
      case "real": return "::real";
      case "ARRAY": return "";
      case "USER-DEFINED": return `::"${udtNames.get(`${table}.${column}`) ?? ""}"`;
      default: return "";
    }
  };

  // 2. Restore in FK-safe order: tables referenced by others first.
  const fkGraph = await db.$queryRawUnsafe(
    `SELECT replace(conrelid::regclass::text, 'public.', '') AS table_name,
            replace(confrelid::regclass::text, 'public.', '') AS ref_table
     FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace`,
  );
  const tables = Object.keys(manifest.tables);
  // Kahn topological sort: insert referenced tables before referencing ones.
  const deps = new Map(tables.map((t) => [t, new Set()]));
  for (const edge of fkGraph) {
    if (deps.has(edge.table_name) && deps.has(edge.ref_table) && edge.table_name !== edge.ref_table) {
      deps.get(edge.table_name).add(edge.ref_table);
    }
  }
  const order = [];
  const resolved = new Set();
  while (order.length < tables.length) {
    const ready = tables.filter((t) => !resolved.has(t) && [...deps.get(t)].every((d) => resolved.has(d)));
    if (ready.length === 0) {
      // Cycles (self-references excluded) — append remaining alphabetically.
      order.push(...tables.filter((t) => !resolved.has(t)).sort());
      break;
    }
    ready.sort();
    for (const t of ready) { resolved.add(t); order.push(t); }
  }

  // 3. Load every table, then verify counts and checksums.
  let failures = 0;
  for (const table of order) {
    const file = resolve(backupDir, `${table}.jsonl`);
    const expected = manifest.tables[table];
    const lines = existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean) : [];
    let inserted = 0;
    for (const line of lines) {
      const row = JSON.parse(line);
      const cols = Object.keys(row);
      if (cols.length === 0) continue;
      const jsonColumns = new Set(expected.jsonColumns ?? []);
      const values = cols.map((c) => (jsonColumns.has(c) ? JSON.stringify(row[c]) : row[c]));
      const casts = cols.map((c) => castFor(table, c, columnTypes.get(`${table}.${c}`) ?? ""));
      const placeholders = cols.map((c, index) => `$${index + 1}${casts[index]}`).join(", ");
      try {
        await db.$executeRawUnsafe(
          `INSERT INTO ${quoteIdent(table)} (${cols.map(quoteIdent).join(", ")})
           VALUES (${placeholders}) ON CONFLICT DO NOTHING`,
          ...values.map((value) => (typeof value === "bigint" ? value.toString() : value)),
        );
        inserted += 1;
      } catch (error) {
        console.error(`restore insert failed for ${table}: ${String(error).slice(0, 160)}`);
        failures += 1;
      }
    }
    const restored = await db.$queryRawUnsafe(`SELECT COUNT(*)::int AS count FROM ${quoteIdent(table)}`);
    const actualCount = restored[0].count;
    const actualChecksum = createHash("sha256")
      .update(
        (
          await db.$queryRawUnsafe(`SELECT ${expected.columns.map(quoteIdent).join(", ")} FROM ${quoteIdent(table)}`)
        )
          .map((row) => JSON.stringify(row, (_, value) => (typeof value === "bigint" ? value.toString() : value)))
          .join("\n"),
      )
      .digest("hex");
    const countOk = actualCount === expected.rows;
    const checksumOk = actualChecksum === expected.sha256;
    const status = countOk && checksumOk ? "OK" : "MISMATCH";
    if (status === "MISMATCH") failures += 1;
    console.log(`${table}: expected ${expected.rows} rows/${expected.sha256.slice(0, 8)}, got ${actualCount}/${actualChecksum.slice(0, 8)} -> ${status}`);
  }

  await db.$disconnect();
  if (failures > 0) {
    console.error(`RESTORE VERIFICATION FAILED: ${failures} table issue(s).`);
    process.exit(1);
  }
  console.log("RESTORE VERIFIED: every table matches the backup manifest.");
}

main().catch((error) => {
  console.error("restore verification failed:", String(error).slice(0, 400));
  process.exit(1);
});
