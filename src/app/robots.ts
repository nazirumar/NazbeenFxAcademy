import type { MetadataRoute } from "next";
import { getAppBaseUrl } from "@/lib/app-url";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Auth, dashboards and admin are never indexed.
        disallow: [
          "/api/",
          "/admin",
          "/dashboard",
          "/login",
          "/register",
          "/forgot-password",
          "/access-denied",
        ],
      },
    ],
    sitemap: `${getAppBaseUrl()}/sitemap.xml`,
  };
}
