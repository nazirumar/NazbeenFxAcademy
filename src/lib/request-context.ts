import { headers } from "next/headers";

/**
 * Phase 15 — correlation id propagation. `src/middleware.ts` assigns an
 * `x-request-id` to every request; privileged actions attach it to their
 * audit entries so forensic log lines can be joined end to end.
 */
export async function getRequestCorrelationId(): Promise<string | undefined> {
  try {
    const headerBag = await headers();
    return headerBag.get("x-request-id") ?? undefined;
  } catch {
    // Outside a request scope (tests, jobs) — no correlation id available.
    return undefined;
  }
}
