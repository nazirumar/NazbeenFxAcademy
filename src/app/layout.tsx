import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/shared/toaster";
import { ThemeProvider } from "@/components/shared/theme-provider";
import { ServiceWorkerRegister } from "@/components/shared/service-worker-register";
import { getAppBaseUrl } from "@/lib/app-url";
import { SOCIAL_IMAGES } from "@/config/visual-assets";
import { getPublicBrandConfig } from "@/modules/brand/service";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const baseUrl = getAppBaseUrl();

/**
 * Global metadata resolves DB-backed brand identity with a static fallback.
 * A missing platform-settings table must never break app startup.
 */
export async function generateMetadata(): Promise<Metadata> {
  const brand = await getPublicBrandConfig();
  const ogImage = brand.ogImageAssetId
    ? `/api/media/${brand.ogImageAssetId}`
    : SOCIAL_IMAGES.openGraph;
  return {
    metadataBase: new URL(baseUrl),
    title: {
      default: `${brand.name} — ${brand.tagline}`,
      template: `%s — ${brand.name}`,
    },
    description: brand.description,
    applicationName: brand.name,
    keywords: [
      "forex education",
      "trading education",
      "trading psychology",
      "risk management",
      "trading journal",
      "market analysis",
    ],
    robots: { index: true, follow: true },
    openGraph: {
      type: "website",
      siteName: brand.name,
      title: `${brand.name} — ${brand.tagline}`,
      description: brand.description,
      url: baseUrl,
      locale: "en_US",
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: `${brand.name} — ${brand.tagline}`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${brand.name} — ${brand.tagline}`,
      description: brand.description,
      images: [ogImage],
    },
    manifest: "/manifest.webmanifest",
    icons: {
      icon: [
        ...(brand.faviconAssetId
          ? [{ url: `/api/media/${brand.faviconAssetId}`, type: "image/png" }]
          : []),
        { url: "/icon.svg", type: "image/svg+xml" },
        { url: "/favicon.ico", sizes: "16x16 32x32 48x48" },
        { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
      shortcut: ["/favicon.ico"],
    },
    appleWebApp: {
      capable: true,
      title: brand.shortName,
      statusBarStyle: "black-translucent",
    },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0b0d10" },
    { media: "(prefers-color-scheme: light)", color: "#f3f5f7" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // The proxy generates a nonce per request; next-themes writes an inline
  // bootstrap script, so it needs the nonce to survive the strict CSP.
  const [brand, headerStore] = await Promise.all([getPublicBrandConfig(), headers()]);
  const nonce = headerStore.get("x-nonce") ?? undefined;
  const fontVariable = brand.fontPreset === "system" ? "" : geistSans.variable;
  return (
    <html
      lang="en"
      suppressHydrationWarning
      data-brand-primary={brand.primaryColor}
      data-brand-accent={brand.accentColor}
      data-brand-font={brand.fontPreset}
      className={`${fontVariable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <ThemeProvider
          attribute="class"
          defaultTheme={brand.themeModeDefault}
          enableSystem
          disableTransitionOnChange
          nonce={nonce}
        >
          {children}
          <Toaster />
          <ServiceWorkerRegister />
        </ThemeProvider>
      </body>
    </html>
  );
}
