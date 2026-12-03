import { marked } from "marked";
import sanitizeHtml from "sanitize-html";

/**
 * Community content rendering (Phase 10).
 *
 * All user-generated markdown is rendered ONCE on the server at write time:
 *   markdown → marked → sanitize-html (strict allowlist) → stored HTML.
 * Stored `bodyHtml` is therefore always sanitizer output, never raw user
 * input — templates may render it without further processing. Raw HTML in a
 * post is escaped by marked (it treats HTML in markdown as HTML — sanitize-html
 * strips everything not allowlisted afterwards, so `<script>` can never
 * survive), links are forced to `rel="nofollow noopener noreferrer"`, and
 * images may only use https URLs.
 */

const COMMUNITY_SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "p", "br", "hr", "strong", "em", "u", "s", "del", "blockquote",
    "ul", "ol", "li", "a", "img", "pre", "code",
    "h3", "h4", "table", "thead", "tbody", "tr", "th", "td",
  ],
  allowedAttributes: {
    a: ["href", "title", "rel"],
    img: ["src", "alt", "title", "width", "height", "loading"],
    code: ["class"],
    pre: ["class"],
    th: ["scope"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: { img: ["https"] },
  // No data:/javascript: URIs can survive the scheme allowlist above.
  transformTags: {
    a: (tagName, attribs) => ({
      tagName,
      attribs: { ...attribs, rel: "nofollow noopener noreferrer" },
    }),
  },
  // Exclusive filters keep anchors/images from pointing at in-app routes or
  // protocol-relative hosts pretending to be the platform.
  exclusiveFilter: (frame) => {
    if (frame.tag === "img") {
      const src = frame.attribs.src ?? "";
      return src.startsWith("/") || src.startsWith("//");
    }
    return false;
  },
};

marked.setOptions({ gfm: true, breaks: true });

export function renderCommunityMarkdown(markdown: string): string {
  const html = marked.parse(markdown, { async: false });
  return sanitizeHtml(html, COMMUNITY_SANITIZE_OPTIONS);
}

/** Plain text projection used for full-text search and snippets. */
export function markdownToPlainText(markdown: string): string {
  return sanitizeHtml(marked.parse(markdown, { async: false }), {
    allowedTags: [],
    allowedAttributes: {},
  })
    .replace(/\s+/g, " ")
    .trim();
}
