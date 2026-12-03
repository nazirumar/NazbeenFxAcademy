/**
 * Development seed — IDEMPOTENT.
 *
 * Rules enforced here:
 *  - No admin account is ever created (use `npm run admin:create`).
 *  - No production password is hardcoded; demo credentials are dev-only and
 *    printed only when SEED_DEMO_DATA="true".
 *  - Without SEED_DEMO_DATA="true" this script is a no-op, so it is safe to
 *    run against any database.
 *
 * Run: npm run db:seed
 */
import { PrismaClient, Role, AccountStatus } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

// Dev-only default; overridden by SEED_DEMO_PASSWORD. Never used unless
// SEED_DEMO_DATA="true". Do NOT reuse these values in production.
const DEMO_PASSWORD_FALLBACK = "Nazbeen-Demo-2026";

async function main(): Promise<void> {
  const demoEnabled = process.env.SEED_DEMO_DATA === "true";

  if (!demoEnabled) {
    console.log(
      '[seed] SEED_DEMO_DATA is not "true" — skipping demo data (no changes made).\n' +
        "[seed] No admin accounts are created by this seed. To bootstrap your first\n" +
        "[seed] admin securely, run: npm run admin:create",
    );
    return;
  }

  const demoPassword = process.env.SEED_DEMO_PASSWORD ?? DEMO_PASSWORD_FALLBACK;
  const passwordHash = await bcrypt.hash(demoPassword, 12);

  const demoStudent = await prisma.user.upsert({
    where: { email: "demo.student@nazbeen.example" },
    update: { status: AccountStatus.ACTIVE, role: Role.STUDENT },
    create: {
      email: "demo.student@nazbeen.example",
      name: "Demo Student",
      role: Role.STUDENT,
      status: AccountStatus.ACTIVE,
      passwordHash,
      profile: {
        create: {
          displayName: "Demo Student",
          bio: "Seed-created demo account for local development only.",
          timezone: "UTC",
          preferredLanguage: "en",
        },
      },
    },
  });

  const [userCount, profileCount] = await Promise.all([
    prisma.user.count(),
    prisma.profile.count(),
  ]);

  console.log(
    `[seed] Demo data ready (idempotent upsert).\n` +
      `[seed]   demo student: ${demoStudent.email}\n` +
      `[seed]   dev-only password: ${demoPassword} (override with SEED_DEMO_PASSWORD)\n` +
      `[seed]   users: ${userCount}, profiles: ${profileCount}\n` +
      `[seed] No admin account was created. Use \`npm run admin:create\` to bootstrap one.`,
  );
}

main()
  .catch((error) => {
    console.error("[seed] failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
