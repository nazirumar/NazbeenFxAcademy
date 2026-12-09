import "server-only";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { verifyPassword, DUMMY_PASSWORD_HASH } from "@/lib/security/password";
import { consumeLoginTicket } from "@/modules/auth/two-factor";
import { shouldUseSecureCookies } from "@/lib/session-cookie";
import { loginSchema } from "@/modules/auth/schemas";
import { isSuperuserEmail } from "@/modules/auth/superuser";
import type { Role } from "@/modules/auth/roles";
import type { UserStatus } from "@/types/auth";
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

const log = logger.child("auth");

/** Keeps a transient-failure log line readable (Prisma errors are multi-line). */
function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.length > 200 ? `${message.slice(0, 197)}...` : message;
}

const REMEMBERED_SESSION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days (cookie maxAge)
const SHORT_SESSION_MS = 12 * 60 * 60 * 1000; // 12 hours

const USE_SECURE_COOKIES = shouldUseSecureCookies(env.AUTH_URL, env.NODE_ENV);

// Google is enabled only when both credentials are present; without them the
// app keeps working with credentials alone (no broken button, no startup error).
const GOOGLE_CLIENT_ID = env.AUTH_GOOGLE_ID ?? env.GOOGLE_CLIENT_ID ?? null;
const GOOGLE_CLIENT_SECRET = env.AUTH_GOOGLE_SECRET ?? env.GOOGLE_CLIENT_SECRET ?? null;
export const googleOAuthEnabled = Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET);

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(db),
  secret: env.AUTH_SECRET,
  trustHost: env.AUTH_TRUST_HOST ?? env.NODE_ENV !== "production",
  session: { strategy: "jwt" },
  // Phase 15 — explicit cookie hardening: HTTP-only, SameSite Lax, Secure over
  // HTTPS only (see USE_SECURE_COOKIES: localhost development and plain-HTTP
  // deployments intentionally keep working).
  cookies: {
    sessionToken: {
      name: USE_SECURE_COOKIES ? "__Secure-authjs.session-token" : "authjs.session-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: USE_SECURE_COOKIES,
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
        // One-time ticket minted after a verified TOTP/recovery code. When
        // present it replaces email/password for this call (see authorize).
        ticket: {},
      },
      authorize: async (credentials) => {
        const remember = credentials?.remember === "true";

        // Step two of a two-factor login: the ticket was signed by the server
        // after the code verified, and consuming it here is one-time only.
        if (typeof credentials?.ticket === "string" && credentials.ticket.length > 0) {
          const consumed = await consumeLoginTicket(credentials.ticket);
          if (!consumed) return null;
          const user = await db.user.findUnique({
            where: { id: consumed.userId },
            select: {
              id: true,
              email: true,
              name: true,
              image: true,
              role: true,
              status: true,
              sessionVersion: true,
            },
          });
          if (!user || user.status !== "ACTIVE") return null;
          return {
            id: user.id,
            email: user.email,
            name: user.name,
            image: user.image,
            role: user.role as Role,
            status: user.status,
            sessionVersion: user.sessionVersion,
            remember: consumed.remember,
          };
        }

        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) return null;

        const { email, password } = parsed.data;
        const user = await db.user.findUnique({
          where: { email },
          select: {
            id: true,
            email: true,
            name: true,
            image: true,
            passwordHash: true,
            role: true,
            status: true,
            sessionVersion: true,
            twoFactor: { select: { confirmedAt: true } },
          },
        });

        const passwordHash = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
        const passwordValid = await verifyPassword(password, passwordHash);

        // Uniform rejection: missing user, missing credentials provider link,
        // wrong password, or non-ACTIVE status all look identical.
        if (!user || !user.passwordHash || !passwordValid) {
          // Phase 14 — security monitoring: failures recorded without raw secrets.
          const { recordSecurityEvent } = await import("@/modules/admin/observability");
          await recordSecurityEvent({
            kind: "LOGIN_FAILURE",
            severity: "INFO",
            userEmail: email,
            subject: email.slice(0, 64),
            detail: "Failed credentials sign-in (reason withheld)",
          });
          return null;
        }
        if (user.status !== "ACTIVE") {
          const { recordSecurityEvent } = await import("@/modules/admin/observability");
          await recordSecurityEvent({
            kind: "LOGIN_FAILURE",
            severity: "WARNING",
            userId: user.id,
            userEmail: user.email,
            subject: user.email.slice(0, 64),
            detail: "Sign-in attempt on a non-active account",
          });
          return null;
        }

        // Defence in depth: the login action already stops at a challenge, but
        // a direct POST to the Auth.js callback must not mint a session for an
        // account that still owes its second factor. Only a one-time ticket
        // (minted after the code verified) can sign such a user in.
        if (user.twoFactor?.confirmedAt) {
          const { recordSecurityEvent } = await import("@/modules/admin/observability");
          await recordSecurityEvent({
            kind: "LOGIN_FAILURE",
            severity: "WARNING",
            userId: user.id,
            userEmail: user.email,
            subject: user.email.slice(0, 64),
            detail: "Password sign-in refused: authenticator code required",
          });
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
    // Google OAuth is additive: credentials remain the primary sign-in and
    // the provider is registered only when configured. New Google users get
    // the schema defaults (STUDENT / ACTIVE). Email-based linking is allowed
    // because Google only returns verified addresses — someone who controls
    // the Google inbox controls the same email anyway — so an existing
    // password account (e.g. the owner) can use "Continue with Google".
    ...(googleOAuthEnabled
      ? [
          Google({
            clientId: GOOGLE_CLIENT_ID!,
            clientSecret: GOOGLE_CLIENT_SECRET!,
            allowDangerousEmailAccountLinking: true,
          }),
        ]
      : []),
  ],
  callbacks: {
    async signIn({ user, account }) {
      // OAuth users bypass the credentials authorize() check, so enforce the
      // same account-status rule here before any session is issued.
      if (account?.provider === "google") {
        const email = user.email?.trim().toLowerCase();
        if (!email) return false;
        const existing = await db.user.findUnique({
          where: { email },
          select: { id: true, status: true },
        });
        if (existing && existing.status !== "ACTIVE") {
          const { recordSecurityEvent } = await import("@/modules/admin/observability");
          await recordSecurityEvent({
            kind: "LOGIN_FAILURE",
            severity: "WARNING",
            userId: existing.id,
            userEmail: email,
            subject: email.slice(0, 64),
            detail: "Google sign-in attempt on a non-active account",
          });
          return false;
        }

        // A confirmed authenticator must not be bypassable through an OAuth
        // provider. Send the user back to the password + code flow instead of
        // silently downgrading their second factor.
        if (existing) {
          const twoFactor = await db.userTwoFactor.findUnique({
            where: { userId: existing.id },
            select: { confirmedAt: true },
          });
          if (twoFactor?.confirmedAt) {
            const { recordSecurityEvent } = await import("@/modules/admin/observability");
            await recordSecurityEvent({
              kind: "LOGIN_FAILURE",
              severity: "INFO",
              userId: existing.id,
              userEmail: email,
              subject: email.slice(0, 64),
              detail: "Google sign-in blocked: the account requires its authenticator code",
            });
            return "/login?error=TwoFactorRequired";
          }
        }
      }
      return true;
    },
    async jwt({ token, user, account }) {
      // Fresh sign-in: stamp identity, session version and the expiry deadline.
      // Credentials users already carry role/status; the OAuth adapter user may
      // not, so read the authoritative row from the database in that case.
      if (user && user.id) {
        const snapshot =
          user.role && user.status && typeof user.sessionVersion === "number"
            ? { role: user.role, status: user.status, sessionVersion: user.sessionVersion }
            : await db.user.findUnique({
                where: { id: user.id },
                select: { role: true, status: true, sessionVersion: true },
              });
        if (!snapshot || snapshot.status !== "ACTIVE" || !snapshot.role) {
          return {} as JWT;
        }
        token.id = user.id;
        token.role = snapshot.role as Role;
        token.status = snapshot.status as UserStatus;
        token.sv = snapshot.sessionVersion;
        // Owner accounts are always SUPER_ADMIN (verified email required).
        if (isSuperuserEmail(user.email)) {
          try {
            const owner = await db.user.findUnique({
              where: { id: user.id },
              select: { emailVerified: true },
            });
            if (owner?.emailVerified) token.role = "SUPER_ADMIN";
          } catch (error) {
            // The snapshot above came from the same database; a blip here must
            // not fail an otherwise valid sign-in.
            log.warn("sign-in: owner verification lookup failed", {
              reason: describeError(error),
            });
          }
        }
        // OAuth has no "remember me" checkbox; a Google-verified sign-in is
        // treated as remembered so the user is not signed out every 12 hours.
        const remembered = user.remember === true || account?.provider === "google";
        token.sessionExpiresAt =
          Date.now() + (remembered ? REMEMBERED_SESSION_MS : SHORT_SESSION_MS);
        return token;
      }

      // Remember-me expiry: the cookie may live 30 days, but an unchecked
      // session is dead after 12 hours. An empty token yields no session.
      if (typeof token.sessionExpiresAt === "number" && Date.now() > token.sessionExpiresAt) {
        return {} as JWT;
      }

      // Session invalidation: a JWT stamped with an older sessionVersion is
      // rejected immediately (password change/reset, email change, admin
      // force-signout). Deleted and non-ACTIVE accounts lose their session
      // here too. Tokens minted before these claims existed are backfilled
      // from the database instead of being rejected.
      if (token.id) {
        let current: {
          role: Role;
          status: UserStatus;
          sessionVersion: number;
          email: string;
          emailVerified: Date | null;
        } | null;

        try {
          current = await db.user.findUnique({
            where: { id: token.id },
            select: {
              role: true,
              status: true,
              sessionVersion: true,
              email: true,
              emailVerified: true,
            },
          });
        } catch (error) {
          // Auth.js treats ANY error thrown by this callback as an invalid
          // token and deletes the session cookies. A transient database
          // failure (slow or unreachable Postgres) must not sign the user out
          // — keep the signed token and re-check on the next request.
          log.warn("session revalidation skipped: database unavailable", {
            reason: describeError(error),
          });
          return token;
        }

        if (!current || current.status !== "ACTIVE") return {} as JWT;
        if (typeof token.sv === "number" && current.sessionVersion !== token.sv) {
          return {} as JWT;
        }

        // Keep the claims in step with the database so role changes take
        // effect immediately and the session callback always has a user id.
        token.sv = current.sessionVersion;
        token.role = current.role;
        token.status = current.status;

        // Keep owner accounts at SUPER_ADMIN even for sessions minted before
        // the promotion (and even if the stored role was demoted).
        if (current.emailVerified && isSuperuserEmail(current.email)) {
          token.role = "SUPER_ADMIN";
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
