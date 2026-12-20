import { MarketingFooter } from "@/components/marketing/site-footer";
import { MarketingNavbar } from "@/components/marketing/site-header";
import { MaintenanceBanner } from "@/components/shared/maintenance-banner";
import { SITE } from "@/config/site";
import { getAppBaseUrl } from "@/lib/app-url";
import { getCurrentUser } from "@/lib/authorization";
import { headers } from "next/headers";

const baseUrl = getAppBaseUrl();

/** Accurate organization + site structured data (static, reviewed content). */
const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: SITE.name,
  url: baseUrl,
  description: SITE.description,
  slogan: SITE.tagline,
};

const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE.name,
  url: baseUrl,
};

/**
 * Public marketing shell. The navbar is session-aware (Dashboard + account
 * menu for signed-in visitors), so this layout reads the session and the
 * route group renders per request instead of being fully static.
 */
export default async function MarketingLayout({ children }: LayoutProps<"/">) {
  const [user, headerStore] = await Promise.all([getCurrentUser(), headers()]);
  const nonce = headerStore.get("x-nonce") ?? undefined;
  return (
    <div className="flex min-h-svh flex-col">
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
      />
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
      />
      <MaintenanceBanner />
      <MarketingNavbar user={user} />
      <main className="flex-1">{children}</main>
      <MarketingFooter />
    </div>
  );
}
