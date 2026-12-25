import Link from "next/link";
import { Logo } from "@/components/shared/logo";
import { FOOTER_NAV } from "@/config/navigation";
import { getPublicBrandConfig } from "@/modules/brand/service";

/**
 * Marketing footer. Brand identity comes from DB-backed settings with safe
 * fallbacks; social links appear only when real http(s) URLs are configured.
 */
export async function MarketingFooter() {
  const brand = await getPublicBrandConfig();
  return (
    <footer className="mt-auto border-t border-border bg-card/50">
      <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 md:grid-cols-[1.4fr_repeat(4,1fr)]">
          <div className="space-y-3">
            <Logo
              name={brand.name}
              tagline={brand.tagline}
              mediaId={brand.logoAssetId}
              darkMediaId={brand.logoDarkAssetId}
            />
            <p className="max-w-sm text-sm text-muted-foreground">{brand.description}</p>
            {brand.supportEmail ? (
              <p className="text-sm text-muted-foreground">
                Support:{" "}
                <a
                  href={`mailto:${brand.supportEmail}`}
                  className="text-foreground underline-offset-4 hover:underline"
                >
                  {brand.supportEmail}
                </a>
              </p>
            ) : null}
            {brand.socialLinks.length > 0 ? (
              <div className="flex flex-wrap gap-3 pt-1">
                {brand.socialLinks.map((link) => (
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
          <p className="text-xs leading-relaxed text-muted-foreground">{brand.riskDisclaimer}</p>
          <p className="text-xs text-muted-foreground">
            © {new Date().getFullYear()} {brand.name}. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
