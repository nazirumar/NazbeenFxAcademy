import { MarketingFooter } from "@/components/marketing/site-footer";
import { MarketingNavbar } from "@/components/marketing/site-header";
import { MaintenanceBanner } from "@/components/shared/maintenance-banner";
import { getAppBaseUrl } from "@/lib/app-url";
import { getCurrentUser } from "@/lib/authorization";
import { getPublicBrandConfig } from "@/modules/brand/service";
import { headers } from "next/headers";

/**
 * Public marketing shell. The navbar is session-aware (Dashboard + account
 * menu for signed-in visitors), so this layout reads the session and the
 * route group renders per request instead of being fully static.
 */
export default async function MarketingLayout({ children }: LayoutProps<"/">) {
  const [user, brand, headerStore] = await Promise.all([
    getCurrentUser(),
    getPublicBrandConfig(),
    headers(),
  ]);
  const nonce = headerStore.get("x-nonce") ?? undefined;
  const baseUrl = getAppBaseUrl();
  const organizationJsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: brand.name,
    url: baseUrl,
    description: brand.description,
    slogan: brand.tagline,
  };
  const websiteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: brand.name,
    url: baseUrl,
  };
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
      <MarketingNavbar
        user={user}
        brand={{
          name: brand.name,
          tagline: brand.tagline,
          logoAssetId: brand.logoAssetId,
          logoDarkAssetId: brand.logoDarkAssetId,
        }}
      />
      <main className="flex-1">{children}</main>
      <MarketingFooter />
    </div>
  );
}
