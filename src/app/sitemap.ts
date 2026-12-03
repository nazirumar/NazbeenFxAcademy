import type { MetadataRoute } from "next";
import { COURSES } from "@/config/academy-data";
import { RESOURCES } from "@/config/resources-data";
import { SITE } from "@/config/site";

/**
 * Marketing-site sitemap. Public content routes only — auth, dashboard and
 * admin areas are deliberately excluded.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { path: "" },
    { path: "/academy" },
    { path: "/resources" },
    { path: "/tools" },
    { path: "/pricing" },
    { path: "/about" },
    { path: "/contact" },
    { path: "/faq" },
    { path: "/terms" },
    { path: "/privacy" },
    { path: "/risk-disclosure" },
  ].map(({ path }) => ({
    url: `${SITE.url}${path}`,
    lastModified: now,
    changeFrequency: path === "" ? "weekly" : "monthly",
    priority: path === "" ? 1 : 0.7,
  }));

  const courseRoutes: MetadataRoute.Sitemap = COURSES.map((course) => ({
    url: `${SITE.url}/academy/${course.slug}`,
    lastModified: now,
    changeFrequency: "monthly",
    priority: 0.6,
  }));

  const resourceRoutes: MetadataRoute.Sitemap = RESOURCES.map((article) => ({
    url: `${SITE.url}/resources/${article.slug}`,
    lastModified: new Date(article.updatedAt),
    changeFrequency: "monthly",
    priority: 0.6,
  }));

  return [...staticRoutes, ...courseRoutes, ...resourceRoutes];
}
