import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { deleteObject, getObject, getObjectStorageConfig, putObject } from "@/lib/object-storage";

/**
 * Journal attachment storage (Phase 07).
 *
 * A pluggable adapter interface with a local-disk driver and a Neon Object
 * Storage (S3-compatible) driver. Bytes NEVER leave the server through a
 * static path — every read flows through the ownership-checked attachments
 * route, and storage keys carry no user data (random UUID + extension).
 *
 * Configuration: Neon Object Storage is active when the injected AWS_* /
 * STORAGE_* variables are present (production). Otherwise the local driver is
 * active when JOURNAL_UPLOAD_DIR is set (the repo defaults it to
 * .data/journal-uploads in development). Without a configured driver the UI
 * shows a truthful "not configured" message instead of pretending an upload
 * succeeded.
 */

export const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export interface StorageDriver {
  readonly id: string;
  isConfigured(): boolean;
  put(key: string, bytes: Uint8Array, contentType?: string): Promise<void>;
  get(key: string): Promise<Uint8Array | null>;
  remove(key: string): Promise<void>;
}

function localRoot(): string | null {
  const configured = process.env.JOURNAL_UPLOAD_DIR;
  if (configured && configured.length > 0) return configured;
  if (process.env.NODE_ENV !== "production") {
    return path.join(process.cwd(), ".data", "journal-uploads");
  }
  return null; // Production requires an explicit, deliberate configuration.
}

const localDriver: StorageDriver = {
  id: "local-disk",
  isConfigured: () => localRoot() !== null,
  async put(key, bytes) {
    const root = localRoot();
    if (!root) throw new Error("storage_not_configured");
    const target = path.join(root, key);
    if (!target.startsWith(root)) throw new Error("invalid_storage_key");
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, bytes);
  },
  async get(key) {
    const root = localRoot();
    if (!root) throw new Error("storage_not_configured");
    const target = path.join(root, key);
    if (!target.startsWith(root)) throw new Error("invalid_storage_key");
    try {
      return new Uint8Array(await readFile(target));
    } catch {
      return null;
    }
  },
  async remove(key) {
    const root = localRoot();
    if (!root) throw new Error("storage_not_configured");
    const target = path.join(root, key);
    if (!target.startsWith(root)) throw new Error("invalid_storage_key");
    await unlink(target).catch(() => undefined);
  },
};

/** Neon Object Storage driver — used whenever the branch credentials exist. */
const s3Driver: StorageDriver = {
  id: "neon-object-storage",
  isConfigured: () => getObjectStorageConfig() !== null,
  async put(key, bytes, contentType) {
    await putObject(key, bytes, { contentType });
  },
  async get(key) {
    return getObject(key);
  },
  async remove(key) {
    await deleteObject(key);
  },
};

/** The active driver: Neon Object Storage when configured, else local disk. */
export function getStorageDriver(): StorageDriver {
  return s3Driver.isConfigured() ? s3Driver : localDriver;
}

export function storageConfigured(): boolean {
  return getStorageDriver().isConfigured();
}

// ---------------------------------------------------------------------------
// Content validation — MIME type AND magic bytes (declared type is untrusted)
// ---------------------------------------------------------------------------

const MAGIC_SIGNATURES: { mimeType: string; bytes: number[] }[] = [
  { mimeType: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47] },
  { mimeType: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
  { mimeType: "image/webp", bytes: [0x52, 0x49, 0x46, 0x46] }, // RIFF….WEBP
];

/**
 * Validates an upload against the allow-list, its declared MIME type, and
 * the actual leading bytes. Executables, SVGs (scriptable) and anything
 * misdeclared are rejected.
 */
export function validateImageUpload(
  bytes: Uint8Array,
  declaredMimeType: string,
): { ok: true; mimeType: string } | { ok: false; error: string } {
  if (!ALLOWED_IMAGE_TYPES.has(declaredMimeType)) {
    return { ok: false, error: "Only PNG, JPEG or WebP images are allowed." };
  }
  if (bytes.byteLength === 0) {
    return { ok: false, error: "The file is empty." };
  }
  if (bytes.byteLength > MAX_SCREENSHOT_BYTES) {
    return { ok: false, error: "Images are limited to 5 MB." };
  }
  const signature = MAGIC_SIGNATURES.find((candidate) =>
    candidate.bytes.every((byte, index) => bytes[index] === byte),
  );
  if (!signature) {
    return { ok: false, error: "The file content is not a valid PNG, JPEG or WebP image." };
  }
  if (signature.mimeType === "image/webp") {
    const riffTag = new TextDecoder().decode(bytes.slice(8, 12));
    if (riffTag !== "WEBP") {
      return { ok: false, error: "The file content is not a valid WebP image." };
    }
  }
  if (signature.mimeType !== declaredMimeType) {
    return { ok: false, error: "The file content does not match its declared type." };
  }
  return { ok: true, mimeType: declaredMimeType };
}

/** Safe storage key: random UUID + validated extension — no user input. */
export function buildStorageKey(mimeType: string): string {
  const extension = mimeType === "image/png" ? "png" : mimeType === "image/jpeg" ? "jpg" : "webp";
  return `${new Date().getUTCFullYear()}/${randomUUID()}.${extension}`;
}

/** SHA-256 content hash — cheap duplicate detection aid for debugging. */
export function contentHash(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}
