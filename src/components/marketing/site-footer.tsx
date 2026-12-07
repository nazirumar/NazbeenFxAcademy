import Link from "next/link";
import { Logo } from "@/components/shared/logo";
import { FOOTER_NAV } from "@/config/navigation";
import { SITE } from "@/config/site";
import { getSettingValue } from "@/modules/admin/platform";

/**
 * Marketing footer. Social links are intentionally omitted — none are
 * configured; adding them means adding real, active accounts. The display name
 * and support address come from Admin → Settings, falling back to SITE.
 */
export async function MarketingFooter() {
  const [displayName, supportEmail] = await Promise.all([
    getSettingValue("platform.display_name").catch(() => null),
    getSettingValue("platform.support_email").catch(() => null),
  ]);
  const siteName = displayName?.trim() || SITE.name;

  return (
    <footer className="mt-auto border-t border-border bg-card/50">
      <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 md:grid-cols-[1.4fr_repeat(4,1fr)]">
          <div className="space-y-3">
            <Logo />
            <p className="max-w-sm text-sm text-muted-foreground">{SITE.description}</p>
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
