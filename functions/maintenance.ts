import { attachDatabasePool } from "@neon/functions";
import { parseTriggerDelivery } from "@neon/functions/triggers";
import { Pool } from "pg";

/**
 * Nightly data maintenance (Neon Function, deployed with the branch).
 *
 * Runs next to Postgres on the branch and is invoked by a Neon Function
 * Trigger on a UTC cron — no external scheduler needed. It removes rows the
 * app has already stopped using:
 *
 *   - expired Auth.js sessions and verification tokens
 *   - read notifications older than 180 days
 *
 * The handler only accepts trigger deliveries (Neon signs them with the
 * `x-neon-trigger-invocation-id` header), so the public URL cannot be used to
 * run arbitrary cleanup. An unauthenticated GET is refused.
 */

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
attachDatabasePool(pool);

interface CleanupCounts {
  sessions: number;
  verificationTokens: number;
  notifications: number;
}

async function runCleanup(): Promise<CleanupCounts> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const sessions = await client.query(`delete from "sessions" where "expires" < now()`);
    const verificationTokens = await client.query(
      `delete from "verification_tokens" where "expires" < now()`,
    );
    const notifications = await client.query(
      `delete from "notifications" where "readAt" is not null and "createdAt" < now() - interval '180 days'`,
    );
    await client.query("commit");
    return {
      sessions: sessions.rowCount ?? 0,
      verificationTokens: verificationTokens.rowCount ?? 0,
      notifications: notifications.rowCount ?? 0,
    };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

const handler = {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return Response.json({ error: "method_not_allowed" }, { status: 405 });
    }

    const parsed = await parseTriggerDelivery(request);
    if (!parsed.ok) {
      return Response.json(
        { error: parsed.error },
        { status: parsed.error === "invalid_body" ? 400 : 401 },
      );
    }

    if (parsed.invocation.type !== "schedule") {
      return Response.json({ error: "unsupported_trigger" }, { status: 400 });
    }

    try {
      const deleted = await runCleanup();
      return Response.json({
        ok: true,
        trigger: parsed.invocation.trigger.name,
        scheduledAt: parsed.invocation.data.scheduledAt,
        deleted,
      });
    } catch {
      return Response.json({ ok: false, error: "cleanup_failed" }, { status: 500 });
    }
  },
};

export default handler;
