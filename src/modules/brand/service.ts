import "server-only";
import { getSettingValue } from "@/modules/admin/platform";
import { logger } from "@/lib/logger";
import { BRAND_KEYS, DEFAULT_BRAND_CONFIG, resolveBrandConfig, type PublicBrandConfig } from "@/modules/brand/config";

const log = logger.child("brand:service");

/**
 * Public brand read. Every lookup is defensive: a missing table, disabled CMS
 * integration or unavailable database must never break the public site. In
 * those cases the reviewed static config is used.
 */
export async function getPublicBrandConfig(): Promise<PublicBrandConfig> {
  const keys = Object.values(BRAND_KEYS);
  try {
    const values = await Promise.all(
      keys.map(async (key) => [key, await getSettingValue(key).catch(() => null)] as const),
    );
    return resolveBrandConfig(Object.fromEntries(values));
  } catch (error) {
    log.warn("brand settings unavailable — using static identity", { error: String(error) });
    return DEFAULT_BRAND_CONFIG;
  }
}
