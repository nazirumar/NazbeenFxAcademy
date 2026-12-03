/**
 * Applies the Phase 09 retrieval indexes (FTS + trigram). Run once after
 * `prisma migrate deploy` on a fresh database: `npx tsx scripts/apply-phase09-indexes.ts`
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
void (async () => {
  await db.$executeRawUnsafe("CREATE EXTENSION IF NOT EXISTS pg_trgm");
  await db.$executeRawUnsafe(
    "CREATE INDEX IF NOT EXISTS knowledge_chunks_fts_idx ON knowledge_chunks USING gin (to_tsvector('english', content))",
  );
  await db.$executeRawUnsafe(
    "CREATE INDEX IF NOT EXISTS knowledge_chunks_trgm_idx ON knowledge_chunks USING gin (content gin_trgm_ops)",
  );
  console.log("phase09 retrieval indexes ready");
  await db.$disconnect();
})();
