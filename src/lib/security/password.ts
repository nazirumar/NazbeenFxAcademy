/**
 * Password hashing (bcrypt via bcryptjs — pure JS, works on Windows without
 * native build tools). Only hashes are ever stored (`User.passwordHash`).
 *
 * Not marked `server-only` because the admin bootstrap script
 * (scripts/create-admin.ts) reuses it outside of Next.js; it must never be
 * imported from a Client Component regardless.
 */
import bcrypt from "bcryptjs";

const BCRYPT_ROUNDS = 12;

/**
 * Precomputed bcrypt hash of random junk — never matches a real password.
 * Used so a missing account still costs a full comparison (no timing leak).
 */
export const DUMMY_PASSWORD_HASH = "$2b$12$h5EkYbNhfYnqhO140UA2qu7VZIa1G9TafcuPwl4LU0lmj2oXZiyfy";

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  try {
    return await bcrypt.compare(plain, hash);
  } catch {
    // Malformed hash or unexpected library error — treat as failed login.
    return false;
  }
}
