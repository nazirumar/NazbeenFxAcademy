/**
 * Community text utilities (Phase 10) — pure functions, unit-tested.
 *
 * Mentions use @username tokens. Resolution to real users happens in the
 * service layer; these helpers only parse and validate. Mentioning yourself,
 * staff handles that do not exist, or a user who blocked the author is
 * handled by the service (silently skipped — never an error the author sees).
 */

const MENTION_PATTERN = /(?:^|[\s(])@([a-z0-9_-]{3,20})(?=$|[\s.,!?;:)])/gi;

/** Extracts unique @username candidates from a markdown body. */
export function parseMentions(body: string): string[] {
  const found = new Set<string>();
  for (const match of body.matchAll(MENTION_PATTERN)) {
    if (match[1]) found.add(match[1].toLowerCase());
  }
  return [...found];
}

export const USERNAME_PATTERN = /^[a-z0-9_-]{3,20}$/;

export const RESERVED_USERNAMES = new Set([
  "admin", "administrator", "moderator", "mod", "nazbeen", "support",
  "staff", "official", "system", "root", "everyone", "here", "null", "undefined",
]);

export function validateUsername(username: string): { valid: boolean; reason?: string } {
  const value = username.trim().toLowerCase();
  if (!USERNAME_PATTERN.test(value)) {
    return { valid: false, reason: "Use 3-20 characters: lowercase letters, numbers, dashes or underscores." };
  }
  if (RESERVED_USERNAMES.has(value)) {
    return { valid: false, reason: "That username is reserved." };
  }
  return { valid: true };
}

export const MAX_TAGS_PER_DISCUSSION = 5;
const TAG_PATTERN = /^[a-z0-9][a-z0-9-]{1,23}$/;

/** Normalizes and validates tags; returns the valid subset (max 5). */
export function normalizeTags(raw: string[]): string[] {
  const seen = new Set<string>();
  for (const item of raw) {
    const tag = item.trim().toLowerCase().replace(/\s+/g, "-");
    if (TAG_PATTERN.test(tag)) seen.add(tag);
    if (seen.size >= MAX_TAGS_PER_DISCUSSION) break;
  }
  return [...seen];
}

/** Reply nesting is capped so rendering can never recurse deeply. */
export const MAX_REPLY_DEPTH = 4;

export function nextReplyDepth(parentDepth: number): number | null {
  const depth = parentDepth + 1;
  return depth > MAX_REPLY_DEPTH ? null : depth;
}

/** Discussion title rules: 8-140 chars after trimming. */
export function validateDiscussionTitle(title: string): boolean {
  const trimmed = title.trim();
  return trimmed.length >= 8 && trimmed.length <= 140;
}

/** Body rules: 20-8000 chars of markdown after trimming. */
export function validateDiscussionBody(body: string): boolean {
  const trimmed = body.trim();
  return trimmed.length >= 20 && trimmed.length <= 8000;
}
