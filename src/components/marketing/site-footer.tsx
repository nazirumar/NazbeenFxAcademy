import Link from "next/link";
import { Logo } from "@/components/shared/logo";
import { FOOTER_NAV } from "@/config/navigation";
import { SITE } from "@/config/site";
import { getSettingValue } from "@/modules/admin/platform";

/**
 * Marketing footer. Social links render only when real URLs are configured in
 * Admin settings. Display name/support address come from settings with safe
 * fallbacks to config defaults.
 */
export async function MarketingFooter() {
  const [displayName, description, supportEmail, xUrl, youtubeUrl, instagramUrl, telegramUrl] =
    await Promise.all([
      getSettingValue("platform.display_name").catch(() => null),
      getSettingValue("platform.description").catch(() => null),
      getSettingValue("platform.support_email").catch(() => null),
      getSettingValue("platform.social_x_url").catch(() => null),
      getSettingValue("platform.social_youtube_url").catch(() => null),
      getSettingValue("platform.social_instagram_url").catch(() => null),
      getSettingValue("platform.social_telegram_url").catch(() => null),
    ]);
  const siteName = displayName?.trim() || SITE.name;
  const siteDescription = description?.trim() || SITE.description;
  const socialLinks = [
    { label: "X", href: xUrl?.trim() },
    { label: "YouTube", href: youtubeUrl?.trim() },
    { label: "Instagram", href: instagramUrl?.trim() },
    { label: "Telegram", href: telegramUrl?.trim() },
  ].filter((item): item is { label: string; href: string } => Boolean(item.href));

  return (
    <footer className="mt-auto border-t border-border bg-card/50">
      <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 md:grid-cols-[1.4fr_repeat(4,1fr)]">
          <div className="space-y-3">
            <Logo />
            <p className="max-w-sm text-sm text-muted-foreground">{siteDescription}</p>
            {supportEmail?.trim() ? (
              <p className="text-sm text-muted-foreground">
                Support:{" "}
                <a
                  href={`mailto:${supportEmail.trim()}`}
                  className="text-foreground underline-offset-4 hover:underline"
                >
                  {supportEmail.trim()}
                </a>
              </p>
            ) : null}
            {socialLinks.length > 0 ? (
              <div className="flex flex-wrap gap-3 pt-1">
                {socialLinks.map((link) => (
                  <a
                    key={link.label}
                    href={link.href}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
                  >
                    {link.label}
                  </a>
                ))}
              </div>
            ) : null}
          </div>
          {FOOTER_NAV.map((column) => (
            <nav key={column.title} aria-label={column.title} className="space-y-3">
              <h2 className="text-xs font-semibold tracking-wider text-foreground uppercase">
                {column.title}
              </h2>
              <ul className="space-y-2">
                {column.links.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="text-sm text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-10 space-y-3 border-t border-border pt-6">
          <p className="text-xs leading-relaxed text-muted-foreground">{SITE.riskDisclaimer}</p>
          <p className="text-xs text-muted-foreground">
            © {new Date().getFullYear()} {siteName}. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
