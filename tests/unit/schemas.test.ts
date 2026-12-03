import { describe, expect, it } from "vitest";
import { loginSchema, registerSchema } from "@/modules/auth/schemas";

describe("registerSchema", () => {
  it("accepts a valid registration and normalizes email to lowercase", () => {
    const result = registerSchema.safeParse({
      name: "  Ada Example  ",
      email: "Ada.Example@EXAMPLE.com ",
      password: "Sup3rSecure!",
      confirmPassword: "Sup3rSecure!",
      acceptTerms: true,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.name).toBe("Ada Example");
      expect(result.data.email).toBe("ada.example@example.com");
    }
  });

  it("rejects an invalid email", () => {
    const result = registerSchema.safeParse({
      name: "Ada",
      email: "not-an-email",
      password: "Sup3rSecure!",
      acceptTerms: true,
    });
    expect(result.success).toBe(false);
  });

  it("rejects names shorter than 2 characters", () => {
    const result = registerSchema.safeParse({
      name: "A",
      email: "a@example.com",
      password: "Sup3rSecure!",
      acceptTerms: true,
    });
    expect(result.success).toBe(false);
  });

  it("rejects passwords without a digit", () => {
    const result = registerSchema.safeParse({
      name: "Ada",
      email: "a@example.com",
      password: "OnlyLettersHere",
      acceptTerms: true,
    });
    expect(result.success).toBe(false);
  });

  it("rejects passwords without a letter", () => {
    const result = registerSchema.safeParse({
      name: "Ada",
      email: "a@example.com",
      password: "123456789012",
      acceptTerms: true,
    });
    expect(result.success).toBe(false);
  });

  it("rejects passwords shorter than 10 characters", () => {
    const result = registerSchema.safeParse({
      name: "Ada",
      email: "a@example.com",
      password: "Short1",
      acceptTerms: true,
    });
    expect(result.success).toBe(false);
  });

  it("rejects passwords longer than 72 characters (bcrypt limit)", () => {
    const result = registerSchema.safeParse({
      name: "Ada",
      email: "a@example.com",
      password: `a1${"a".repeat(71)}`,
      acceptTerms: true,
    });
    expect(result.success).toBe(false);
  });

  it("requires accepting the terms", () => {
    const result = registerSchema.safeParse({
      name: "Ada",
      email: "a@example.com",
      password: "Sup3rSecure!",
      confirmPassword: "Sup3rSecure!",
      acceptTerms: false,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe("You must accept the Terms of Service");
    }
  });

  it("rejects mismatched password confirmation", () => {
    const result = registerSchema.safeParse({
      name: "Ada",
      email: "a@example.com",
      password: "Sup3rSecure!",
      confirmPassword: "Different1!",
      acceptTerms: true,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const confirmIssue = result.error.issues.find((issue) => issue.path.includes("confirmPassword"));
      expect(confirmIssue?.message).toBe("Passwords do not match");
    }
  });
});

describe("loginSchema", () => {
  it("accepts credentials and lowercases the email", () => {
    const result = loginSchema.safeParse({ email: "USER@Example.COM", password: "whatever1" });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe("user@example.com");
    }
  });

  it("rejects an empty password", () => {
    const result = loginSchema.safeParse({ email: "user@example.com", password: "" });
    expect(result.success).toBe(false);
  });

  it("rejects an empty email", () => {
    const result = loginSchema.safeParse({ email: "", password: "whatever1" });
    expect(result.success).toBe(false);
  });
});
