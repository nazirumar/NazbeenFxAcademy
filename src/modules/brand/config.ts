import { SITE } from "@/config/site";

/**
 * Brand configuration is stored as ordinary PlatformSetting rows and resolved
 * through a strict allowlist. Admin-supplied CSS, scripts or arbitrary font
 * strings are never accepted; only the predefined tokens below reach the UI.
 */
export const BRAND_KEYS = {
  displayName: "platform.display_name",
  tagline: "platform.tagline",
  description: "platform.description",
  supportEmail: "platform.support_email",
  xUrl: "platform.social_x_url",
  youtubeUrl: "platform.social_youtube_url",
  instagramUrl: "platform.social_instagram_url",
  telegramUrl: "platform.social_telegram_url",
  logoAssetId: "brand.logo_asset_id",
  logoDarkAssetId: "brand.logo_dark_asset_id",
  faviconAssetId: "brand.favicon_asset_id",
  ogImageAssetId: "brand.og_image_asset_id",
  primaryColor: "brand.primary_color",
  accentColor: "brand.accent_color",
  fontPreset: "brand.font_preset",
  themeModeDefault: "brand.theme_mode_default",
} as const;

export const BRAND_COLOR_TOKENS = ["gold", "emerald", "blue", "slate"] as const;
export const BRAND_FONT_PRESETS = ["geist", "system"] as const;
export const BRAND_THEME_MODES = ["dark", "light", "system"] as const;

export const BRAND_SETTING_KEYS: readonly string[] = Object.values(BRAND_KEYS);

/** Preflight used by the Brand Manager before any setting rows are written. */
export function validateBrandSettingValue(key: string, value: string): string | null {
  if (value.length > 500) return "Values must be 500 characters or fewer.";
  if (key === BRAND_KEYS.supportEmail && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return "Provide a valid support email, or leave it empty.";
  }
  if (key.startsWith("platform.social_") && value) {
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" && url.protocol !== "http:") return "Social links must use http(s).";
    } catch {
      return "Social links must be valid http(s) URLs.";
    }
  }
  if (key.endsWith("_asset_id") && value && !/^[a-zA-Z0-9_-]{1,64}$/.test(value)) {
    return "Choose a Media Library asset, or leave the field empty.";
  }
  if ((key === BRAND_KEYS.primaryColor || key === BRAND_KEYS.accentColor) && !BRAND_COLOR_TOKENS.includes(value as BrandColorToken)) {
    return "Choose a predefined color token.";
  }
  if (key === BRAND_KEYS.fontPreset && !BRAND_FONT_PRESETS.includes(value as BrandFontPreset)) {
    return "Choose a predefined font preset.";
  }
  if (key === BRAND_KEYS.themeModeDefault && !BRAND_THEME_MODES.includes(value as BrandThemeMode)) {
    return "Choose dark, light or system.";
  }
  return null;
}

export type BrandColorToken = (typeof BRAND_COLOR_TOKENS)[number];
export type BrandFontPreset = (typeof BRAND_FONT_PRESETS)[number];
export type BrandThemeMode = (typeof BRAND_THEME_MODES)[number];

export interface PublicBrandConfig {
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  supportEmail: string | null;
  socialLinks: { label: string; href: string }[];
  logoAssetId: string | null;
  logoDarkAssetId: string | null;
  faviconAssetId: string | null;
  ogImageAssetId: string | null;
  primaryColor: BrandColorToken;
  accentColor: BrandColorToken;
  fontPreset: BrandFontPreset;
  themeModeDefault: BrandThemeMode;
  riskDisclaimer: string;
}

function safeText(value: string | null | undefined, fallback: string, max: number): string {
  const trimmed = value?.trim();
  return trimmed && trimmed.length <= max ? trimmed : fallback;
}

function safeAssetId(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed && /^[a-zA-Z0-9_-]{1,64}$/.test(trimmed) ? trimmed : null;
}

function safeHttpUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? trimmed : null;
  } catch {
    return null;
  }
}

function inList<T extends string>(value: string | null | undefined, values: readonly T[], fallback: T): T {
  const trimmed = value?.trim();
  return values.find((entry) => entry === trimmed) ?? fallback;
}

/** Resolves raw setting values into safe, renderable brand config. */
export function resolveBrandConfig(values: Record<string, string | null>): PublicBrandConfig {
  const socialLinks = [
    { label: "X", href: safeHttpUrl(values[BRAND_KEYS.xUrl]) },
    { label: "YouTube", href: safeHttpUrl(values[BRAND_KEYS.youtubeUrl]) },
    { label: "Instagram", href: safeHttpUrl(values[BRAND_KEYS.instagramUrl]) },
    { label: "Telegram", href: safeHttpUrl(values[BRAND_KEYS.telegramUrl]) },
  ].filter((item): item is { label: string; href: string } => Boolean(item.href));

  const email = values[BRAND_KEYS.supportEmail]?.trim();
  return {
    name: safeText(values[BRAND_KEYS.displayName], SITE.name, 120),
    shortName: SITE.shortName,
    tagline: safeText(values[BRAND_KEYS.tagline], SITE.tagline, 160),
    description: safeText(values[BRAND_KEYS.description], SITE.description, 500),
    supportEmail: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
    socialLinks,
    logoAssetId: safeAssetId(values[BRAND_KEYS.logoAssetId]),
    logoDarkAssetId: safeAssetId(values[BRAND_KEYS.logoDarkAssetId]),
    faviconAssetId: safeAssetId(values[BRAND_KEYS.faviconAssetId]),
    ogImageAssetId: safeAssetId(values[BRAND_KEYS.ogImageAssetId]),
    primaryColor: inList(values[BRAND_KEYS.primaryColor], BRAND_COLOR_TOKENS, "emerald"),
    accentColor: inList(values[BRAND_KEYS.accentColor], BRAND_COLOR_TOKENS, "emerald"),
    fontPreset: inList(values[BRAND_KEYS.fontPreset], BRAND_FONT_PRESETS, "geist"),
    themeModeDefault: inList(values[BRAND_KEYS.themeModeDefault], BRAND_THEME_MODES, "dark"),
    riskDisclaimer: SITE.riskDisclaimer,
  };
}

/** Fallback used when settings are unavailable (e.g. migration not deployed). */
export const DEFAULT_BRAND_CONFIG = resolveBrandConfig({});
