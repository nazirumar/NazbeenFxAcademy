import type { MetadataRoute } from "next";
import { SITE } from "@/config/site";

/**
 * Web app manifest (served at /manifest.webmanifest).
 *
 * Installing the app is a browser feature: the manifest makes the Academy
 * installable and gives it a standalone window. It does not cache user data
 * beyond the offline notice — the service worker never stores authenticated
 * pages, so a shared device cannot leak a previous session offline.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE.name,
    short_name: SITE.shortName,
    description: SITE.description,
    id: "/",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#0b1220",
    theme_color: "#0b1220",
    lang: "en",
    categories: ["education", "finance"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      { name: "Trading journal", short_name: "Journal", url: "/dashboard/journal" },
      { name: "Academy", short_name: "Academy", url: "/academy" },
      { name: "Notifications", short_name: "Alerts", url: "/dashboard/notifications" },
    ],
  };
}
