import { describe, expect, it } from "vitest";
import { generateToken, hashToken, safeEqualHex } from "@/lib/tokens";

describe("token generation", () => {
  it("produces opaque url-safe tokens with matching SHA-256 hashes", () => {
    const { token, tokenHash } = generateToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(tokenHash).toBe(hashToken(token));
  });

  it("generates unique tokens across many calls", () => {
    const tokens = new Set(Array.from({ length: 100 }, () => generateToken().token));
    expect(tokens.size).toBe(100);
  });

  it("hashes the same token deterministically and different tokens differently", () => {
    expect(hashToken("abc")).toBe(hashToken("abc"));
    expect(hashToken("abc")).not.toBe(hashToken("abd"));
  });

  it("safeEqualHex compares in constant time semantics (equal length only)", () => {
    const a = hashToken("abc");
    expect(safeEqualHex(a, hashToken("abc"))).toBe(true);
    expect(safeEqualHex(a, hashToken("abd"))).toBe(false);
    expect(safeEqualHex(a, "short")).toBe(false);
  });
});
