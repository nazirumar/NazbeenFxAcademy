import "server-only";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { verifyPassword } from "@/lib/security/password";
import { loginSchema } from "@/modules/auth/schemas";
import type { Role } from "@/modules/auth/roles";
import type { JWT } from "next-auth/jwt";

/**
 * Auth.js v5 configuration (JWT sessions — required for credentials auth).
 *
 * Anti-enumeration: when the account does not exist we still run a bcrypt
 * comparison against a fixed dummy hash, so response timing does not reveal
 * whether an email is registered. All credential failures return the same
 * generic error.
 *
 * Session lifetime: Auth.js fixes the cookie/JWT expiry to `session.maxAge`
 * (30 days). "Remember me" is enforced on top of that with a
 * `sessionExpiresAt` claim — unchecked sessions expire server-side after
 * 12 hours even though the cookie lives longer. `sv` (sessionVersion) is
 * re-checked against the database on every request so password changes,
 * resets and email changes invalidate existing JWTs immediately.
 */

// Precomputed bcrypt hash of random junk — never matches a real password.
const DUMMY_HASH = "$2b$12$h5EkYbNhfYnqhO140UA2qu7VZIa1G9TafcuPwl4LU0lmj2oXZiyfy";

const REMEMBERED_SESSION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days (cookie maxAge)
const SHORT_SESSION_MS = 12 * 60 * 60 * 1000; // 12 hours

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(db),
  secret: env.AUTH_SECRET,
  trustHost: env.AUTH_TRUST_HOST ?? env.NODE_ENV !== "production",
  session: { strategy: "jwt" },
  // Phase 15 — explicit cookie hardening: HTTP-only, SameSite Lax, Secure in
  // production (localhost development intentionally allows plain HTTP).
  cookies: {
    sessionToken: {
      name: process.env.NODE_ENV === "production"
        ? "__Secure-authjs.session-token"
        : "authjs.session-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      },
    },
  },
  pages: { signIn: "/login", error: "/login" },
  providers: [
    Credentials({
      credentials: {
        email: {},
        password: {},
        remember: {},
      },
      authorize: async (credentials) => {
        const remember = credentials?.remember === "true";

        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) return null;

        const { email, password } = parsed.data;
        const user = await db.user.findUnique({
          where: { email },
          select: { id: true, email: true, name: true, image: true, passwordHash: true, role: true, status: true, sessionVersion: true },
        });

        const passwordHash = user?.passwordHash ?? DUMMY_HASH;
        const passwordValid = await verifyPassword(password, passwordHash);

        // Uniform rejection: missing user, missing credentials provider link,
        // wrong password, or non-ACTIVE status all look identical.
        if (!user || !user.passwordHash || !passwordValid) {
          // Phase 14 — security monitoring: failures recorded without raw secrets.
          const { recordSecurityEvent } = await import("@/modules/admin/observability");
          await recordSecurityEvent({ kind: "LOGIN_FAILURE", severity: "INFO", userEmail: email, subject: email.slice(0, 64), detail: "Failed credentials sign-in (reason withheld)" });
          return null;
        }
        if (user.status !== "ACTIVE") {
          const { recordSecurityEvent } = await import("@/modules/admin/observability");
          await recordSecurityEvent({ kind: "LOGIN_FAILURE", severity: "WARNING", userId: user.id, userEmail: user.email, subject: user.email.slice(0, 64), detail: "Sign-in attempt on a non-active account" });
          return null;
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
          role: user.role as Role,
          status: user.status,
          sessionVersion: user.sessionVersion,
          remember,
        };
      },
    }),
    // Google OAuth is prepared for a later phase but intentionally not
    // enabled: it must not require credentials to run locally. See docs/setup.md.
  ],
  callbacks: {
    async jwt({ token, user }) {
      // Fresh credentials sign-in: stamp identity, session version and the
      // remember-me deadline onto the token.
      if (user && user.id && user.role && user.status) {
        token.id = user.id;
        token.role = user.role;
        token.status = user.status;
        token.sv = user.sessionVersion;
        token.sessionExpiresAt = Date.now() + (user.remember ? REMEMBERED_SESSION_MS : SHORT_SESSION_MS);
        return token;
      }

      // Remember-me expiry: the cookie may live 30 days, but an unchecked
      // session is dead after 12 hours. An empty token yields no session.
      if (typeof token.sessionExpiresAt === "number" && Date.now() > token.sessionExpiresAt) {
        return {} as JWT;
      }

      // Session invalidation: a JWT stamped with an older sessionVersion is
      // rejected immediately (password change/reset, email change, admin
      // force-signout). Deleted users also lose their session here.
      if (typeof token.sv === "number" && token.id) {
        const current = await db.user.findUnique({
          where: { id: token.id },
          select: { sessionVersion: true, status: true },
        });
        if (!current || current.sessionVersion !== token.sv || current.status !== "ACTIVE") {
          return {} as JWT;
        }
      }

      return token;
    },
    session({ session, token }) {
      if (session.user && token.id && token.role && token.status) {
        session.user.id = token.id;
        session.user.role = token.role;
        session.user.status = token.status;
      }
      return session;
    },
  },
});
