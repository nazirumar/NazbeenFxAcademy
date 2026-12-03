import { describe, expect, it } from "vitest";

/**
 * Phase 10 community — pure-function tests: markdown sanitization (XSS),
 * mention parsing, username/tag validation, reply-depth caps.
 */
import { markdownToPlainText, renderCommunityMarkdown } from "@/modules/community/markdown";
import {
  MAX_REPLY_DEPTH, nextReplyDepth, normalizeTags, parseMentions, validateDiscussionBody,
  validateDiscussionTitle, validateUsername,
} from "@/modules/community/text";

describe("community markdown sanitization (XSS)", () => {
  it("strips scripts and event handlers from raw HTML in posts", () => {
    const out = renderCommunityMarkdown("Hello <script>alert(1)</script> world <img src=x onerror=alert(1)>");
    expect(out).not.toContain("script");
    expect(out).not.toContain("alert");
    expect(out).not.toContain("onerror");
    expect(out).toContain("world");
  });

  it("never allows javascript: or data: URLs", () => {
    const out = renderCommunityMarkdown("[click](javascript:alert(1)) [img](data:text/html;base64,PHNjcmlwdD4)");
    expect(out).not.toContain("javascript:");
    expect(out).not.toContain("data:");
  });

  it("forces nofollow on links and https-only for images", () => {
    const out = renderCommunityMarkdown("[docs](https://example.com/a) ![x](http://example.com/i.png)");
    expect(out).toContain('rel="nofollow noopener noreferrer"');
    expect(out).toContain("<img");
  });

  it("blocks protocol-relative and in-app image sources", () => {
    const out = renderCommunityMarkdown("![a](//evil.example.com/x.png) ![b](https://ok.example.com/y.png)");
    expect(out).not.toContain("evil.example.com");
    expect(out).toContain("ok.example.com/y.png");
  });

  it("keeps safe formatting: bold, code, lists, blockquotes", () => {
    const out = renderCommunityMarkdown("**bold** `code`\n\n- item\n\n> quote");
    expect(out).toContain("<strong>bold</strong>");
    expect(out).toContain("<code>code</code>");
    expect(out).toContain("<li>item</li>");
    expect(out).toContain("<blockquote>");
  });

  it("plain-text projection strips markdown syntax and tags", () => {
    const text = markdownToPlainText("# Title\n\n**bold** and [link](https://x.example.com)");
    expect(text).toContain("bold");
    expect(text).not.toContain("**");
    expect(text).not.toContain("<");
  });
});

describe("mention parsing", () => {
  it("extracts unique usernames from prose", () => {
    const mentions = parseMentions("Thanks @process_pip and @risk-first! CC @process_pip (see @mod-team)");
    expect(mentions).toEqual(["process_pip", "risk-first", "mod-team"]);
  });

  it("ignores email-like text and too-short tokens", () => {
    expect(parseMentions("mail me at a@b.com or @ab")).toEqual([]);
  });
});

describe("username validation", () => {
  it("accepts valid handles and lowercases", () => {
    expect(validateUsername("Process-Pip_1")).toEqual({ valid: true });
  });

  it("rejects invalid handles and reserved words", () => {
    expect(validateUsername("ab").valid).toBe(false);
    expect(validateUsername("has space").valid).toBe(false);
    expect(validateUsername("admin").valid).toBe(false);
    expect(validateUsername("moderator").valid).toBe(false);
  });
});

describe("tags and validation", () => {
  it("normalizes tags, dedupes and caps at 5", () => {
    expect(normalizeTags(["Risk Management", "RISK-MANAGEMENT", "pips", "ab", "cd", "ef", "gh", "ij", "kl"])).toEqual([
      "risk-management", "pips", "ab", "cd", "ef",
    ]);
  });

  it("rejects invalid tags silently", () => {
    expect(normalizeTags(["ok-tag", "-bad", "bad tag!", "x"])).toEqual(["ok-tag"]);
  });

  it("enforces title/body length rules", () => {
    expect(validateDiscussionTitle("short")).toBe(false);
    expect(validateDiscussionTitle("x".repeat(141))).toBe(false);
    expect(validateDiscussionTitle("How do I size a EURUSD position properly?")).toBe(true);
    expect(validateDiscussionBody("too short")).toBe(false);
    expect(validateDiscussionBody("y".repeat(8001))).toBe(false);
    expect(validateDiscussionBody("This is a proper question body about position sizing.")).toBe(true);
  });
});

describe("reply depth cap", () => {
  it("caps nesting so rendering can never recurse deeply", () => {
    expect(nextReplyDepth(0)).toBe(1);
    expect(nextReplyDepth(3)).toBe(4);
    expect(nextReplyDepth(MAX_REPLY_DEPTH)).toBeNull();
    expect(nextReplyDepth(50)).toBeNull();
  });
});
