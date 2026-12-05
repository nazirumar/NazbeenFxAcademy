/**
 * Securely bootstrap the first admin (or super admin) account.
 *
 *   npm run admin:create
 *   ADMIN_EMAIL="admin@example.com" ADMIN_PASSWORD="..." npm run admin:create
 *   ADMIN_EMAIL="..." ADMIN_PASSWORD="..." ADMIN_ROLE=SUPER_ADMIN npm run admin:create
 *
 * Behavior:
 *  - Creates the user with the given email if it does not exist, otherwise
 *    promotes the existing user. Never demotes an existing SUPER_ADMIN.
 *  - Refuses to run against a production environment unless
 *    ALLOW_PRODUCTION_ADMIN_CREATE="true" is set explicitly.
 *  - Pass credentials through environment variables, not CLI arguments, to
 *    keep them out of shell history.
 */
import { config as loadEnv } from "dotenv";
import { PrismaClient, Role, AccountStatus } from "@prisma/client";
import bcrypt from "bcryptjs";

// Next loads .env.local before .env; plain tsx does not, so a CLI run with
// ADMIN_EMAIL/ADMIN_PASSWORD in .env.local would otherwise report them missing.
// Real environment variables still win — dotenv never overwrites them.
loadEnv({ path: ".env.local" });
loadEnv();

const prisma = new PrismaClient();

const REQUIRED_ENV = ["ADMIN_EMAIL", "ADMIN_PASSWORD"] as const;

function fail(message: string): never {
  console.error(`[admin:create] ${message}`);
  process.exit(1);
}

async function main(): Promise<void> {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_PRODUCTION_ADMIN_CREATE !== "true"
  ) {
    fail('Refusing to run in production without ALLOW_PRODUCTION_ADMIN_CREATE="true".');
  }

  for (const key of REQUIRED_ENV) {
    if (!process.env[key]) fail(`Missing ${key}. Pass it as an environment variable.`);
  }

  const email = (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? "";
  const ADMIN_ROLE_MAP: Record<string, Role> = {
    ADMIN: Role.ADMIN,
    SUPER_ADMIN: Role.SUPER_ADMIN,
    INSTRUCTOR: Role.INSTRUCTOR,
    MODERATOR: Role.MODERATOR,
  };
  const requestedRole = ADMIN_ROLE_MAP[process.env.ADMIN_ROLE ?? "ADMIN"] ?? Role.ADMIN;

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("ADMIN_EMAIL is not a valid email.");
  if (password.length < 10) fail("ADMIN_PASSWORD must be at least 10 characters.");
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    fail("ADMIN_PASSWORD must contain at least one letter and one number.");
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const existing = await prisma.user.findUnique({ where: { email } });

  if (existing) {
    if (existing.role === Role.SUPER_ADMIN && requestedRole !== Role.SUPER_ADMIN) {
      fail(`User ${email} is already SUPER_ADMIN; refusing to demote.`);
    }

    await prisma.user.update({
      where: { email },
      data: { role: requestedRole, status: AccountStatus.ACTIVE },
    });
    console.log(`[admin:create] Promoted existing user ${email} to ${requestedRole}.`);
    return;
  }

  await prisma.user.create({
    data: {
      email,
      passwordHash,
      role: requestedRole,
      status: AccountStatus.ACTIVE,
      // The operator bootstraps this account directly with a password — there
      // is no verification email to click, so mark it verified instead of
      // showing the admin as an unverified/“inactive” account forever.
      emailVerified: new Date(),
      profile: {
        create: {
          displayName: requestedRole === Role.SUPER_ADMIN ? "Super Admin" : "Admin",
          timezone: "UTC",
        },
      },
    },
  });
  console.log(`[admin:create] Created ${requestedRole} account for ${email}.`);
}

main()
  .catch((error) => {
    console.error("[admin:create] failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
