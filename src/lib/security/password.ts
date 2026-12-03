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
