/**
 * Course media/resource validation (Phase 17 C4).
 *
 * Pure helpers shared by server actions, API routes and unit tests.
 *
 * Private uploads live in the existing storage adapter under opaque keys and
 * are referenced with `managed://courses/<year>/<uuid>.<ext>`. Bytes NEVER
 * leave the server through a static path: every download goes through an
 * access-checked route that verifies enrollment/manager rights first.
 * External references must be explicit public HTTPS URLs.
 */

export const MANAGED_URL_PREFIX = "managed://";
export const MAX_COURSE_RESOURCE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_COURSE_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export const COURSE_RESOURCE_MIME_TYPES = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  txt: "text/plain",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  mp3: "audio/mpeg",
  mp4: "video/mp4",
} as const;

export type CourseResourceExtension = keyof typeof COURSE_RESOURCE_MIME_TYPES;
export type CourseResourceMimeType = (typeof COURSE_RESOURCE_MIME_TYPES)[CourseResourceExtension];

const STORAGE_KEY_PATTERN =
  /^courses\/\d{4}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|png|jpg|webp|txt|docx|pptx|mp3|mp4)$/;

const IPV4_OR_IPV6 = /^(\d{1,3}\.){3}\d{1,3}$|^[0-9a-f:]+$/i;
const PRIVATE_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa"];

export function isManagedAttachmentUrl(value: string): boolean {
  return value.startsWith(MANAGED_URL_PREFIX);
}

/** Returns the validated private storage key, or null for unsafe/malformed refs. */
export function parseManagedStorageKey(value: string): string | null {
  if (!isManagedAttachmentUrl(value)) return null;
  const key = value.slice(MANAGED_URL_PREFIX.length);
  return STORAGE_KEY_PATTERN.test(key) ? key : null;
}

export function mimeTypeForStorageKey(key: string): CourseResourceMimeType | null {
  const match = STORAGE_KEY_PATTERN.exec(key);
  if (!match) return null;
  return COURSE_RESOURCE_MIME_TYPES[match[1] as CourseResourceExtension] ?? null;
}

/**
 * External references are browser-facing links. Only public HTTPS URLs are
 * allowed: no credentials, no loopback/private hosts, no executable schemes.
 */
export function isSafeExternalUrl(raw: string): string | null {
  if (!raw || raw.length > 500) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!host || !host.includes(".")) return null;
  if (PRIVATE_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return null;
  if (IPV4_OR_IPV6.test(host)) return null;
  return url.toString();
}

/** Safe ASCII filename for Content-Disposition (no path parts or control chars). */
export function safeDownloadFilename(title: string): string {
  const cleaned = title
    .normalize("NFKD")
    .replace(/[\\/\r\n"';]+/g, " ")
    .replace(/[^\w.\- ]+/g, " ")
    .replace(/\.{2,}/g, ".")
    .replace(/(^|\s)\.+/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return cleaned || "course-resource";
}

function detectMimeType(bytes: Uint8Array): CourseResourceMimeType | null {
  if (bytes.byteLength === 0) return null;
  const startsWith = (...signature: number[]) =>
    signature.every((byte, index) => bytes[index] === byte);
  const asciiAt = (offset: number, text: string) =>
    new TextDecoder().decode(bytes.slice(offset, offset + text.length)) === text;

  if (startsWith(0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf"; // %PDF-
  if (startsWith(0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (startsWith(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (startsWith(0x52, 0x49, 0x46, 0x46) && asciiAt(8, "WEBP")) return "image/webp";
  if (startsWith(0x50, 0x4b, 0x03, 0x04)) {
    // OOXML containers (.docx/.pptx); clients download with attachment + nosniff.
    return null; // Resolved below using the declared OOXML MIME type.
  }
  if (asciiAt(0, "ID3") || (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0)) {
    return "audio/mpeg";
  }
  if (asciiAt(4, "ftyp")) return "video/mp4";
  return null;
}

const OOXML_TYPES = new Set<CourseResourceMimeType>(
  Object.values(COURSE_RESOURCE_MIME_TYPES).filter((mime) => mime.includes("officedocument")),
);

/**
 * Validates a course resource upload by size, allow-listed declared MIME type
 * and actual magic bytes. Declared MIME types are untrusted.
 */
export function validateCourseResourceUpload(
  bytes: Uint8Array,
  declaredMimeType: string,
): { ok: true; mimeType: CourseResourceMimeType } | { ok: false; error: string } {
  if (!(Object.values(COURSE_RESOURCE_MIME_TYPES) as string[]).includes(declaredMimeType)) {
    return { ok: false, error: "Only PDF, PNG, JPEG, WebP, TXT, DOCX, PPTX, MP3 and MP4 files are allowed." };
  }
  const mime = declaredMimeType as CourseResourceMimeType;
  const maxBytes = mime.startsWith("image/") ? MAX_COURSE_IMAGE_BYTES : MAX_COURSE_RESOURCE_BYTES;
  if (bytes.byteLength === 0) return { ok: false, error: "The file is empty." };
  if (bytes.byteLength > maxBytes) {
    return { ok: false, error: `Files are limited to ${Math.round(maxBytes / (1024 * 1024))} MB.` };
  }

  if (mime === "text/plain") {
    if (bytes.includes(0)) return { ok: false, error: "The text file contains binary data." };
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) {
        return { ok: false, error: "The text file contains unsupported control characters." };
      }
    } catch {
      return { ok: false, error: "Text files must be valid UTF-8." };
    }
    return { ok: true, mimeType: mime };
  }

  if (OOXML_TYPES.has(mime)) {
    if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
      return { ok: true, mimeType: mime };
    }
    return { ok: false, error: "The file content does not match its declared type." };
  }

  const detected = detectMimeType(bytes);
  if (detected !== mime) {
    return { ok: false, error: "The file content does not match its declared type." };
  }
  return { ok: true, mimeType: mime };
}
