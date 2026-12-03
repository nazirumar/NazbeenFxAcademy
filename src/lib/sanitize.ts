import sanitizeHtml from "sanitize-html";

/**
 * Rich-text sanitization for lesson bodies. Educational HTML is stored
 * sanitized with an explicit allowlist — scripts, event handlers, styles and
 * unknown tags are stripped, so authoring can never inject unsafe markup.
 */
const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "h2", "h3", "h4", "p", "br", "hr", "strong", "em", "u", "s", "blockquote",
    "ul", "ol", "li", "a", "img", "figure", "figcaption", "pre", "code",
    "table", "thead", "tbody", "tr", "th", "td", "span", "div",
  ],
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "title", "width", "height", "loading"],
    span: ["class"],
    div: ["class"],
    code: ["class"],
    pre: ["class"],
    th: ["scope"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: { img: ["https", "http"] },
  transformTags: {
    // Links open safely — never trust author-provided rel/target.
    a: (tagName, attribs) => ({
      tagName,
      attribs: { ...attribs, rel: "noopener noreferrer nofollow", target: "_blank" },
    }),
  },
};

export function sanitizeLessonHtml(html: string): string {
  return sanitizeHtml(html, SANITIZE_OPTIONS);
}
