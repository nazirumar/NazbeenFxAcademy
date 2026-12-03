
/**
 * Media provider abstraction (Phase 04).
 *
 * The platform does not run its own streaming server and does not hold any
 * storage credentials: lesson media are REFERENCES (external HTTPS URLs)
 * resolved through this module. When object storage (STORAGE_* env) is
 * provisioned, a signed-URL provider plugs in behind the same interface.
 */

export type MediaKind = "VIDEO" | "AUDIO" | "PDF" | "EMBED";

export interface ResolvedMedia {
  /** How the client should render this reference. */
  renderer: "native-video" | "native-audio" | "document-link" | "embed-iframe" | "unsupported";
  /** Safe URL after validation/normalization (null when unsupported). */
  url: string | null;
  provider: "external" | "none";
  note?: string;
}

const EMBED_HOSTS = new Set([
  "www.youtube.com",
  "youtube.com",
  "youtu.be",
  "player.vimeo.com",
]);

function safeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * YouTube watch/share URLs are converted to the privacy-enhanced
 * nocookie embed host; other hosts must already be embed-friendly.
 */
function toEmbedUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    const host = url.hostname;
    if (host === "youtu.be") {
      const id = url.pathname.slice(1).split("/")[0];
      return id ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}` : null;
    }
    if (host === "youtube.com" || host === "www.youtube.com") {
      const id = url.searchParams.get("v") ?? url.pathname.split("/embed/")[1]?.split("/")[0];
      return id ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}` : null;
    }
    if (EMBED_HOSTS.has(host)) return url.toString();
    return null;
  } catch {
    return null;
  }
}

export function resolveMedia(kind: MediaKind, rawUrl: string | null | undefined): ResolvedMedia {
  const url = safeHttpUrl(rawUrl);
  if (!url) {
    return {
      renderer: "unsupported",
      url: null,
      provider: "none",
      note: kind === "EMBED" ? "Unsupported embed host" : "No valid media reference configured",
    };
  }
  switch (kind) {
    case "VIDEO":
      return { renderer: "native-video", url, provider: "external" };
    case "AUDIO":
      return { renderer: "native-audio", url, provider: "external" };
    case "PDF":
      return { renderer: "document-link", url, provider: "external" };
    case "EMBED": {
      const embed = toEmbedUrl(url);
      return embed
        ? { renderer: "embed-iframe", url: embed, provider: "external" }
        : { renderer: "unsupported", url: null, provider: "none", note: "Unsupported embed host" };
    }
  }
}
