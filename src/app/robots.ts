import type { MetadataRoute } from "next";
import { SITE } from "@/config/site";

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
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}
