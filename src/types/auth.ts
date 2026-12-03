/**
 * Shared auth DTOs and next-auth type augmentation.
 *
 * Role/status are carried in the JWT and refreshed from the database on every
 * request by src/lib/authorization.ts (so suspended users lose access
 * immediately, not at next sign-in).
 */
import type { DefaultSession } from "next-auth";
import type { Role } from "@/modules/auth/roles";

// Load the JWT module so its interface can be augmented below.
import type {} from "next-auth/jwt";

export type UserStatus = "ACTIVE" | "PENDING" | "SUSPENDED" | "BANNED";

/** Safe user shape passed to the client — never includes secrets. */
export interface SessionUser {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
  role: Role;
  status: UserStatus;
  emailVerified: Date | null;
  createdAt: Date;
}

declare module "next-auth" {
  interface User {
    role?: Role;
    status?: UserStatus;
    /** DB sessionVersion at sign-in — embedded in the JWT for revocation. */
    sessionVersion?: number;
    /** Remember-me flag captured from the login form. */
    remember?: boolean;
  }

  interface Session {
    user: DefaultSession["user"] & {
      id: string;
      role: Role;
      status: UserStatus;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: Role;
    status: UserStatus;
    /** Epoch ms when this session dies (remember-me enforcement). */
    sessionExpiresAt?: number;
    /** sessionVersion snapshot — mismatch invalidates the session. */
    sv?: number;
  }
}
