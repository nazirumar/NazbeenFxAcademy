/**
 * Operator password reset for an EXISTING account.
 *
 * Use this when the current password is unknown and the self-service flow is
 * unavailable (email transport not configured), e.g. regaining access to the
 * owner account. It never creates accounts — use `npm run admin:create` for
 * that — and never prints the password or the stored hash.
 *
 *   npm run user:password -- --email=owner@example.com
 *   SET_PASSWORD_EMAIL="owner@example.com" SET_PASSWORD="..." npm run user:password
 *
 * Pass the password through the hidden prompt (default) or the SET_PASSWORD
 * environment variable; it is never accepted as a CLI argument so it stays out
 * of shell history and process listings.
 *
 * Behavior:
 *  - Validates the same rules as the app (10-72 chars, letter + digit).
 *  - Writes a bcrypt hash, increments `sessionVersion` so every existing JWT is
 *    rejected, and retires outstanding password-reset tokens.
 *  - Leaves role and account status untouched; refuses to run against a
 *    production deployment unless ALLOW_PRODUCTION_PASSWORD_SET="true".
 */
import { config as loadEnv } from "dotenv";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

// Next loads .env.local before .env; plain tsx does not.
loadEnv({ path: ".env.local" });
loadEnv();

const prisma = new PrismaClient();

const BCRYPT_ROUNDS = 12;

function fail(message: string): never {
  console.error(`[user:password] ${message}`);
  process.exit(1);
}

function readEmailArgument(): string {
  const fromEnv = (process.env.SET_PASSWORD_EMAIL ?? "").trim().toLowerCase();
  if (fromEnv) return fromEnv;

  const inline = process.argv.find((argument) => argument.startsWith("--email="));
  const fromArgument = inline?.slice("--email=".length).trim().toLowerCase() ?? "";
  if (fromArgument) return fromArgument;

  fail('Missing account email — pass --email="user@example.com" or set SET_PASSWORD_EMAIL.');
}

/** Reads a line from the terminal without echoing it. */
function promptHidden(label: string): Promise<string> {
  if (!process.stdin.isTTY) {
    return Promise.reject(new Error("No interactive terminal — set SET_PASSWORD instead."));
  }

  process.stdout.write(label);
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode?.(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";

    const cleanup = () => {
      stdin.off("data", onData);
      stdin.setRawMode?.(Boolean(wasRaw));
      stdin.pause();
      process.stdout.write("\n");
    };

    const onData = (chunk: string) => {
      for (const character of chunk) {
        if (character === "\r" || character === "\n") {
          cleanup();
          resolve(value);
          return;
        }
        if (character === "\u0003") {
          cleanup();
          reject(new Error("Cancelled."));
          return;
        }
        if (character === "\u007f" || character === "\b") {
          value = value.slice(0, -1);
          continue;
        }
        value += character;
      }
    };

    stdin.on("data", onData);
  });
}

async function resolvePassword(): Promise<string> {
  const fromEnv = process.env.SET_PASSWORD;
  if (fromEnv) return fromEnv;

  const first = await promptHidden("New password (input hidden): ");
  const second = await promptHidden("Repeat new password: ");
  if (first !== second) fail("The two passwords do not match.");
  return first;
}

async function main() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_PRODUCTION_PASSWORD_SET !== "true") {
    fail('Refusing to run with NODE_ENV=production. Set ALLOW_PRODUCTION_PASSWORD_SET="true" to override.');
  }

  const email = readEmailArgument();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(`Not a valid email address: ${email}`);

  const password = await resolvePassword();
  if (password.length < 10 || password.length > 72) fail("Password must be 10-72 characters.");
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    fail("Password must contain at least one letter and one number.");
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, role: true, status: true, emailVerified: true },
  });
  if (!user) {
    fail(`No account with email ${email}. Create it first with npm run admin:create.`);
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  const [updated, retiredTokens] = await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, sessionVersion: { increment: 1 } },
      select: { id: true, role: true, status: true },
    }),
    prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    }),
  ]);

  console.log("[user:password] Password updated.");
  console.log(`  email:        ${user.email}`);
  console.log(`  user id:      ${updated.id}`);
  console.log(`  role:         ${updated.role}`);
  console.log(`  status:       ${updated.status}`);
  console.log(`  email verified: ${user.emailVerified ? "yes" : "no"}`);
  console.log(`  existing sessions revoked: yes (sessionVersion bumped)`);
  console.log(`  reset tokens retired: ${retiredTokens.count}`);
  console.log("  password:     not displayed (bcrypt hash stored only)");
}

main()
  .catch((error) => {
    console.error("[user:password] failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
