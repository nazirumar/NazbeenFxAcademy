import "server-only";
import { SITE } from "@/config/site";

/**
 * The public origin of this deployment.
 *
 * Used for links in outbound email, public metadata (canonical/OG/sitemap/
 * robots) and for the URLs an external scheduler (cron-job.org) has to reach.
 * Order of precedence: explicit `APP_URL`, then `NEXT_PUBLIC_APP_URL` (what
 * the browser uses), then the legacy `NEXT_PUBLIC_SITE_URL`, then `AUTH_URL`,
 * then Vercel's production URL, then the local site config. Trailing slashes
 * are stripped so callers can append paths.
 */
export function getAppBaseUrl(): string {
  const vercelProductionUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const vercelOrigin = vercelProductionUrl
    ? /^https?:\/\//i.test(vercelProductionUrl)
      ? vercelProductionUrl
      : `https://${vercelProductionUrl}`
    : "";
  const raw =
    process.env.APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.AUTH_URL?.trim() ||
    vercelOrigin ||
    SITE.url;
  return raw.replace(/\/+$/, "");
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "[::1]", "::1"]);

/**
 * True when an origin cannot be reached by an external scheduler. Also covers
 * private-range hosts (10.x, 192.168.x, 172.16–31.x) and mDNS `.local` names,
 * which cron-job.org cannot route to either.
 */
export function isLocalBaseUrl(value: string): boolean {
  let host: string;
  try {
    host = new URL(value).hostname.toLowerCase();
  } catch {
    return true;
  }
  if (LOCAL_HOSTS.has(host) || host.endsWith(".local")) return true;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 10) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}
