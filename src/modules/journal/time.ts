/**
 * Impure time helpers (Phase 07) — isolated in plain functions so React
 * components stay pure; the values they produce are intentionally per-request.
 */
export function daysAgoIsoDate(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

export function currentMonthStartIsoDate(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
}

export function anHourAgoLocalInputValue(): string {
  return new Date(Date.now() - 60 * 60_000).toISOString().slice(0, 16);
}
