import { NextResponse } from "next/server";
import { db } from "@/lib/db";

/**
 * Public health probe. Reports only status booleans — no internals, no auth.
 */
export async function GET() {
  let database = "up";
  try {
    await db.$queryRaw`SELECT 1`;
  } catch {
    database = "down";
  }

  const healthy = database === "up";
  return NextResponse.json(
    { status: healthy ? "ok" : "degraded", database, timestamp: new Date().toISOString() },
    { status: healthy ? 200 : 503 },
  );
}
