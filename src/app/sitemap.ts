import type { MetadataRoute } from "next";
import { COURSES } from "@/config/academy-data";
import { RESOURCES } from "@/config/resources-data";
import { getAppBaseUrl } from "@/lib/app-url";
import { isCmsEnabled, listPublishedCmsPages } from "@/modules/cms/service";

/**
 * Marketing-site sitemap. Public content routes only — auth, dashboard and
 * admin areas are deliberately excluded. Published CMS pages are included
 * only when the feature is enabled on this deployment.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const baseUrl = getAppBaseUrl();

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
    url: `${baseUrl}${path}`,
    lastModified: now,
    changeFrequency: path === "" ? "weekly" : "monthly",
    priority: path === "" ? 1 : 0.7,
  }));

  const publicToolPaths = [
    "/tools/position-size",
    "/tools/pip-calculator",
    "/tools/risk-reward",
    "/tools/currency-converter",
    "/tools/gain-loss",
    "/tools/pivot-points",
    "/tools/correlation",
    "/tools/risk-sentiment",
    "/tools/forex-sessions",
    "/tools/economic-calendar",
    "/tools/forex-regulators",
  ] as const;
  const toolRoutes: MetadataRoute.Sitemap = publicToolPaths.map((path) => ({
    url: `${baseUrl}${path}`,
    lastModified: now,
    changeFrequency: "monthly",
    priority: 0.6,
  }));

  const courseRoutes: MetadataRoute.Sitemap = COURSES.map((course) => ({
    url: `${baseUrl}/academy/${course.slug}`,
    lastModified: now,
    changeFrequency: "monthly",
    priority: 0.6,
  }));

  const resourceRoutes: MetadataRoute.Sitemap = RESOURCES.map((article) => ({
    url: `${baseUrl}/resources/${article.slug}`,
    lastModified: new Date(article.updatedAt),
    changeFrequency: "monthly",
    priority: 0.6,
  }));

  let cmsRoutes: MetadataRoute.Sitemap = [];
  if (await isCmsEnabled()) {
    const pages = await listPublishedCmsPages();
    cmsRoutes = pages.map((page) => ({
      url: `${baseUrl}/pages/${page.key}`,
      lastModified: page.updatedAt,
      changeFrequency: "monthly",
      priority: 0.6,
    }));
  }

  return [...staticRoutes, ...toolRoutes, ...courseRoutes, ...resourceRoutes, ...cmsRoutes];
}
