import { PrismaClient } from "@prisma/client";
import { logger } from "../src/lib/logger";

/**
 * One-time activation helper for the Phase 16 CMS feature flag.
 *
 * Deliberately explicit: it requires ACTIVATE_CMS_CONFIRM=CONFIRM and a real
 * SUPER_ADMIN account matching OWNER_EMAIL. It only writes the non-secret
 * `platform.cms_enabled` setting and an audit entry; it never touches secrets
 * or content. Run only after the additive CMS migration has been deployed.
 */
const log = logger.child("activate-cms");

async function main(): Promise<void> {
  if (process.env.ACTIVATE_CMS_CONFIRM !== "CONFIRM") {
    log.error("refusing to activate: set ACTIVATE_CMS_CONFIRM=CONFIRM");
    process.exitCode = 1;
    return;
  }

  if (typeof process.loadEnvFile === "function") process.loadEnvFile(".env");
  const ownerEmail = process.env.OWNER_EMAIL ?? "nazirumar888@gmail.com";
  const db = new PrismaClient();
  try {
    const owner = await db.user.findUnique({
      where: { email: ownerEmail },
      select: { id: true, email: true, role: true, status: true },
    });
    if (!owner || owner.role !== "SUPER_ADMIN" || owner.status !== "ACTIVE") {
      log.error("owner account is not an active SUPER_ADMIN; nothing was changed");
      process.exitCode = 1;
      return;
    }

    const key = "platform.cms_enabled";
    const before = await db.platformSetting.findUnique({ where: { key }, select: { value: true } });
    if (before?.value === "true") {
      log.info("CMS is already enabled; nothing was changed", { key });
      return;
    }

    await db.platformSetting.upsert({
      where: { key },
      create: { key, value: "true", valueType: "bool", updatedById: owner.id },
      update: { value: "true", valueType: "bool", updatedById: owner.id },
      select: { key: true },
    });
    await db.auditLog.create({
      data: {
        actorId: owner.id,
        actorEmail: owner.email,
        action: "settings.updated",
        targetType: "platformSetting",
        targetId: key,
        metadata: { from: before?.value ?? "unset", to: "true", via: "scripts/activate-cms.ts" },
      },
      select: { id: true },
    });
    log.info("CMS enabled (audited)", { key });
  } finally {
    await db.$disconnect();
  }
}

void main();
