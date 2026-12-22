/**
 * Media provider abstraction (Phase 04, hardened in Phase 17 C4).
 *
 * Lesson media are REFERENCES (public HTTPS URLs) resolved through this
 * module. Only allowlisted embed providers are normalized into iframes;
 * arbitrary hosts, executable schemes and unsafe IDs are rejected.
 */

import { isSafeExternalUrl } from "@/modules/courses/media-validation";

export type MediaKind = "VIDEO" | "AUDIO" | "PDF" | "EMBED";

export interface ResolvedMedia {
  /** How the client should render this reference. */
  renderer: "native-video" | "native-audio" | "document-link" | "embed-iframe" | "unsupported";
  /** Safe URL after validation/normalization (null when unsupported). */
  url: string | null;
  provider: "external" | "none";
  note?: string;
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID = /^\d+$/;

function safeHttpUrl(raw: string | null | undefined): string | null {
  return raw ? isSafeExternalUrl(raw) : null;
}

/**
 * YouTube watch/share URLs are converted to the privacy-enhanced
 * nocookie embed host; Vimeo is restricted to numeric player URLs.
 */
function toEmbedUrl(raw: string): string | null {
  const safe = safeHttpUrl(raw);
  if (!safe) return null;
  const url = new URL(safe);
  const host = url.hostname.toLowerCase();

  if (host === "youtu.be" || host === "www.youtu.be") {
    const id = url.pathname.slice(1).split("/")[0];
    return id && YOUTUBE_ID.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
  }
  if (host === "youtube.com" || host === "www.youtube.com" || host === "m.youtube.com") {
    const id = url.searchParams.get("v") ?? url.pathname.split("/embed/")[1]?.split("/")[0];
    return id && YOUTUBE_ID.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
  }
  if (host === "player.vimeo.com") {
    const id = url.pathname.split("/").filter(Boolean).find((segment) => VIMEO_ID.test(segment));
    return id ? `https://player.vimeo.com/video/${id}` : null;
  }
  return null;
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
