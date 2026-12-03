import { matchesMagicBytes } from "@/modules/live/materials";

/**
 * Shared helpers for Phase 11 unit tests — pure re-exports so tests do not
 * pull server-only modules directly.
 */

export function matchesMagicBytesHelper(mimeType: string, bytes: Uint8Array): boolean {
  return matchesMagicBytes(mimeType, bytes);
}

export function slugifySessionTitleShared(title: string): string {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);
  return `${base || "session"}`;
}

export { ALLOWED_RESOURCE_TYPES, buildResourceKey, isConfiguredResourceMime } from "@/modules/live/materials";
