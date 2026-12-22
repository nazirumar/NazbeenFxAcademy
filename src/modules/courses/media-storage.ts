import "server-only";
import { randomUUID } from "node:crypto";
import { getStorageDriver, storageConfigured } from "@/lib/storage";
import {
  COURSE_RESOURCE_MIME_TYPES,
  type CourseResourceMimeType,
  mimeTypeForStorageKey,
  parseManagedStorageKey,
} from "@/modules/courses/media-validation";

/**
 * Private storage helpers for course resources (Phase 17 C4).
 *
 * Reuses the existing pluggable storage adapter (local disk in development,
 * Neon Object Storage in production). Keys carry no user data and downloads
 * always flow through an access-checked route.
 */

const EXTENSION_BY_MIME: Record<CourseResourceMimeType, string> = Object.fromEntries(
  Object.entries(COURSE_RESOURCE_MIME_TYPES).map(([ext, mime]) => [mime, ext]),
) as Record<CourseResourceMimeType, string>;

export function buildCourseStorageKey(mimeType: CourseResourceMimeType): string {
  const extension = EXTENSION_BY_MIME[mimeType];
  return `courses/${new Date().getUTCFullYear()}/${randomUUID()}.${extension}`;
}

export function courseMediaConfigured(): boolean {
  return storageConfigured();
}

export async function putCourseResource(
  storageKey: string,
  bytes: Uint8Array,
  mimeType: CourseResourceMimeType,
): Promise<void> {
  await getStorageDriver().put(storageKey, bytes, mimeType);
}

export async function removeCourseResource(storageKey: string): Promise<void> {
  if (!parseManagedStorageKey(storageKey)) return;
  await getStorageDriver().remove(storageKey).catch(() => undefined);
}

export async function getCourseResource(
  managedUrl: string,
): Promise<{ bytes: Uint8Array; mimeType: CourseResourceMimeType } | null> {
  const storageKey = parseManagedStorageKey(managedUrl);
  if (!storageKey) return null;
  const mimeType = mimeTypeForStorageKey(storageKey);
  if (!mimeType) return null;
  const bytes = await getStorageDriver().get(storageKey);
  return bytes ? { bytes, mimeType } : null;
}
