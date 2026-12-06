/** Tiny fetch helper for the Market Lab / Market Replay client runners. */

type Envelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

async function read<T>(response: Response): Promise<T> {
  let payload: Envelope<T> | null = null;
  try {
    payload = (await response.json()) as Envelope<T>;
  } catch {
    throw new Error("The server returned an unexpected response.");
  }
  if (!response.ok || !payload || payload.ok !== true) {
    throw new Error(payload && payload.ok === false ? payload.error.message : "The request failed.");
  }
  return payload.data;
}

export async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(path, { cache: "no-store" });
  return read<T>(response);
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return read<T>(response);
}

/** Format integer cents as a signed currency string, e.g. 1000000 → $10,000.00. */
export function formatCents(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

/** Format signed cents with an explicit +/− prefix. */
export function formatSignedCents(cents: number): string {
  const formatted = formatCents(Math.abs(cents));
  if (cents === 0) return formatted;
  return `${cents > 0 ? "+" : "−"}${formatted}`;
}
