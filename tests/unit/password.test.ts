import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/security/password";

describe("password hashing", () => {
  it("produces a bcrypt hash that is not the plaintext", async () => {
    const plain = "Sup3rSecret-value!";
    const hash = await hashPassword(plain);
    expect(hash).toMatch(/^\$2[ab]\$\d{2}\$/);
    expect(hash).not.toContain(plain);
  });

  it("verifies the correct password", async () => {
    const hash = await hashPassword("Correct-Horse-1");
    expect(await verifyPassword("Correct-Horse-1", hash)).toBe(true);
  });

  it("rejects a wrong password", async () => {
    const hash = await hashPassword("Correct-Horse-1");
    expect(await verifyPassword("correct-horse-1", hash)).toBe(false);
  });

  it("produces different hashes for the same password (salted)", async () => {
    const [a, b] = await Promise.all([hashPassword("Same-Input-1"), hashPassword("Same-Input-1")]);
    expect(a).not.toBe(b);
  });

  it("treats malformed hashes as failed verification, not a crash", async () => {
    expect(await verifyPassword("anything", "not-a-bcrypt-hash")).toBe(false);
    expect(await verifyPassword("anything", "")).toBe(false);
  });
});
