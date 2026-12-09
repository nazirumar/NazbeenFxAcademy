/**
 * Authenticated encryption for secrets that must be readable again (TOTP
 * shared secrets — unlike passwords, they cannot be hashed).
 *
 * AES-256-GCM with a key derived from the configured key material via
 * HKDF-SHA256. Each ciphertext carries its own random IV and auth tag; the
 * version prefix allows a future rotation without guessing the format.
 *
 * The module is deliberately environment-free: callers pass the key material,
 * which keeps it unit-testable without touching real configuration.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const VERSION = "v1";
const IV_BYTES = 12;
const KEY_BYTES = 32;

function deriveKey(keyMaterial: string): Buffer {
  return Buffer.from(
    hkdfSync(
      "sha256",
      Buffer.from(keyMaterial, "utf8"),
      Buffer.from("nazbeen-academy", "utf8"),
      Buffer.from("two-factor-secret-v1", "utf8"),
      KEY_BYTES,
    ),
  );
}

export interface SecretBox {
  encrypt(plaintext: string): string;
  decrypt(payload: string): string;
}

export function createSecretBox(keyMaterial: string): SecretBox {
  if (keyMaterial.length < 16) {
    throw new Error("Secret-box key material must be at least 16 characters");
  }
  const key = deriveKey(keyMaterial);

  return {
    encrypt(plaintext: string): string {
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
      const tag = cipher.getAuthTag();
      return [
        VERSION,
        iv.toString("base64url"),
        tag.toString("base64url"),
        ciphertext.toString("base64url"),
      ].join(".");
    },

    decrypt(payload: string): string {
      const [version, ivPart, tagPart, cipherPart] = payload.split(".");
      if (version !== VERSION || !ivPart || !tagPart || !cipherPart) {
        throw new Error("Unsupported or malformed encrypted value");
      }
      const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivPart, "base64url"));
      decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
      return Buffer.concat([
        decipher.update(Buffer.from(cipherPart, "base64url")),
        decipher.final(),
      ]).toString("utf8");
    },
  };
}
