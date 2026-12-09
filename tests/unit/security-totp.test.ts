import { describe, expect, it } from "vitest";
import {
  base32Decode,
  base32Encode,
  generateTotpSecret,
  hotpCode,
  totpCode,
  totpStep,
  totpUri,
  verifyTotpCode,
} from "@/lib/security/totp";
import { createSecretBox } from "@/lib/security/secret-box";
import {
  generateRecoveryCodes,
  hashRecoveryCode,
  normalizeRecoveryCode,
} from "@/lib/security/recovery-codes";
import { signTwoFactorTicket, verifyTwoFactorTicket } from "@/lib/security/two-factor-ticket";

/**
 * RFC 6238 Appendix B vectors (HMAC-SHA1). The published values are 8 digits;
 * the app uses 6, so only the requested length changes.
 */
const RFC_SECRET_ASCII = "12345678901234567890";
const RFC_SECRET_BASE32 = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

const RFC_VECTORS: Array<{ seconds: number; eightDigit: string }> = [
  { seconds: 59, eightDigit: "94287082" },
  { seconds: 1111111109, eightDigit: "07081804" },
  { seconds: 1111111111, eightDigit: "14050471" },
  { seconds: 1234567890, eightDigit: "89005924" },
  { seconds: 2000000000, eightDigit: "69279037" },
  { seconds: 20000000000, eightDigit: "65353130" },
];

describe("base32", () => {
  it("matches the RFC 4648 test vector", () => {
    expect(base32Encode(Buffer.from("foobar", "utf8"))).toBe("MZXW6YTBOI");
    expect(base32Decode("MZXW6YTBOI").toString("utf8")).toBe("foobar");
  });

  it("round-trips random secrets and ignores case/spacing/padding", () => {
    const secret = generateTotpSecret();
    const bytes = base32Decode(secret);
    expect(base32Encode(bytes)).toBe(secret);
    expect(base32Decode(secret.toLowerCase())).toEqual(bytes);
    expect(base32Decode(`${secret.slice(0, 4)} ${secret.slice(4)}`)).toEqual(bytes);
  });

  it("generates 160-bit secrets (32 base32 characters)", () => {
    expect(generateTotpSecret()).toMatch(/^[A-Z2-7]{32}$/);
    expect(generateTotpSecret()).not.toBe(generateTotpSecret());
  });

  it("rejects non-base32 characters", () => {
    expect(() => base32Decode("not-base32!")).toThrow();
  });
});

describe("TOTP (RFC 6238)", () => {
  const secret = Buffer.from(RFC_SECRET_ASCII, "utf8");

  it("computes the published 8-digit vectors", () => {
    for (const vector of RFC_VECTORS) {
      expect(hotpCode(secret, totpStep(vector.seconds * 1000), 8)).toBe(vector.eightDigit);
    }
  });

  it("computes 6-digit codes as the truncation of the same HOTP value", () => {
    for (const vector of RFC_VECTORS) {
      expect(totpCode(RFC_SECRET_BASE32, vector.seconds * 1000)).toBe(vector.eightDigit.slice(-6));
    }
  });

  it("accepts the current, previous and next step only", () => {
    const now = 1_700_000_000_000;
    const currentStep = totpStep(now);
    const codeAt = (step: number) => hotpCode(secret, step);

    expect(verifyTotpCode(RFC_SECRET_BASE32, codeAt(currentStep), { nowMs: now }).ok).toBe(true);
    expect(verifyTotpCode(RFC_SECRET_BASE32, codeAt(currentStep - 1), { nowMs: now }).ok).toBe(
      true,
    );
    expect(verifyTotpCode(RFC_SECRET_BASE32, codeAt(currentStep + 1), { nowMs: now }).ok).toBe(
      true,
    );
    expect(verifyTotpCode(RFC_SECRET_BASE32, codeAt(currentStep - 2), { nowMs: now }).ok).toBe(
      false,
    );
    expect(verifyTotpCode(RFC_SECRET_BASE32, codeAt(currentStep + 2), { nowMs: now }).ok).toBe(
      false,
    );
  });

  it("rejects a code whose step was already consumed (replay)", () => {
    const now = 1_700_000_000_000;
    const step = totpStep(now);
    const code = hotpCode(secret, step);
    expect(verifyTotpCode(RFC_SECRET_BASE32, code, { nowMs: now, minStep: step }).ok).toBe(false);
    expect(verifyTotpCode(RFC_SECRET_BASE32, code, { nowMs: now, minStep: step - 1 }).ok).toBe(
      true,
    );
  });

  it("rejects malformed codes", () => {
    for (const bad of ["", "12345", "1234567", "abcdef", "12 34 5x"]) {
      expect(verifyTotpCode(RFC_SECRET_BASE32, bad).ok).toBe(false);
    }
  });

  it("allows separators inside the typed code", () => {
    const now = 1_700_000_000_000;
    const code = hotpCode(secret, totpStep(now));
    const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
    expect(verifyTotpCode(RFC_SECRET_BASE32, spaced, { nowMs: now }).ok).toBe(true);
  });

  it("builds a valid otpauth URI", () => {
    const uri = new URL(
      totpUri({
        secret: RFC_SECRET_BASE32,
        accountName: "Learner@Example.com",
        issuer: "Nazbeen Academy",
      }),
    );
    expect(uri.protocol).toBe("otpauth:");
    expect(uri.hostname).toBe("totp");
    expect(decodeURIComponent(uri.pathname.replace(/^\//, ""))).toBe(
      "Nazbeen Academy:Learner@Example.com",
    );
    expect(uri.searchParams.get("secret")).toBe(RFC_SECRET_BASE32);
    expect(uri.searchParams.get("issuer")).toBe("Nazbeen Academy");
    expect(uri.searchParams.get("digits")).toBe("6");
    expect(uri.searchParams.get("period")).toBe("30");
    expect(uri.searchParams.get("algorithm")).toBe("SHA1");
  });
});

describe("secret box (AES-256-GCM)", () => {
  const box = createSecretBox("unit-test-key-material-0123456789");

  it("round-trips a secret", () => {
    expect(box.decrypt(box.encrypt("JBSWY3DPEHPK3PXP"))).toBe("JBSWY3DPEHPK3PXP");
  });

  it("uses a fresh IV per encryption", () => {
    expect(box.encrypt("same")).not.toBe(box.encrypt("same"));
  });

  it("rejects tampered ciphertext, malformed payloads and the wrong key", () => {
    const payload = box.encrypt("secret-value");
    const parts = payload.split(".");
    const flipped = `${parts[0]}.${parts[1]}.${parts[2]}.${parts[3]!.slice(0, -2)}AA`;
    expect(() => box.decrypt(flipped)).toThrow();
    expect(() => box.decrypt("garbage")).toThrow();
    expect(() => box.decrypt("v2.a.b.c")).toThrow();
    expect(() => createSecretBox("another-key-material-0123456789").decrypt(payload)).toThrow();
  });

  it("refuses short key material", () => {
    expect(() => createSecretBox("short")).toThrow();
  });
});

describe("recovery codes", () => {
  it("generates ten unformatted-ambiguous codes", () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) {
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
    }
  });

  it("normalizes case and separators", () => {
    expect(normalizeRecoveryCode(" abcd-efgh-jklm ")).toBe("ABCDEFGHJKLM");
    expect(normalizeRecoveryCode("ABCDE FGHJK LMNPQ")).toBe("ABCDEFGHJKLMNPQ");
  });

  it("hashes equal inputs equally and different peppers differently", () => {
    expect(hashRecoveryCode("ABCDE-FGHJK-LMNPQ", "pepper-one")).toBe(
      hashRecoveryCode("abcde fghjk lmnpq", "pepper-one"),
    );
    expect(hashRecoveryCode("ABCDE-FGHJK-LMNPQ", "pepper-one")).not.toBe(
      hashRecoveryCode("ABCDE-FGHJK-LMNPQ", "pepper-two"),
    );
  });
});

describe("two-factor ticket", () => {
  const secret = "unit-test-auth-secret-0123456789abcdef";
  const now = 1_700_000_000_000;
  const payload = { challengeId: "ch_1", userId: "user_1", expiresAt: now + 60_000 };

  it("round-trips a signed ticket", () => {
    expect(verifyTwoFactorTicket(signTwoFactorTicket(payload, secret), secret, now)).toEqual(
      payload,
    );
  });

  it("rejects expired tickets", () => {
    const ticket = signTwoFactorTicket(payload, secret);
    expect(verifyTwoFactorTicket(ticket, secret, now + 61_000)).toBeNull();
  });

  it("rejects tampering and wrong secrets", () => {
    const ticket = signTwoFactorTicket(payload, secret);
    const parts = ticket.split(".");
    expect(
      verifyTwoFactorTicket(`${parts[0]}.user_2.${parts[2]}.${parts[3]}`, secret, now),
    ).toBeNull();
    expect(verifyTwoFactorTicket(ticket, `${secret}x`, now)).toBeNull();
    expect(verifyTwoFactorTicket("a.b.c", secret, now)).toBeNull();
  });
});
