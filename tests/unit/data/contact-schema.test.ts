import { describe, expect, it } from "vitest";
import { contactSchema } from "@/modules/contact/schemas";

const validBase = {
  name: "Ada Example",
  email: "Ada@Example.com ",
  subject: "General question",
  message: "This is a long enough message to pass the twenty character minimum.",
};

describe("contactSchema", () => {
  it("accepts a valid submission and normalizes the email", () => {
    const result = contactSchema.safeParse(validBase);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe("ada@example.com");
      expect(result.data.company).toBe("");
    }
  });

  it("tolerates an empty honeypot (normal for humans)", () => {
    const result = contactSchema.safeParse({ ...validBase, company: "" });
    expect(result.success).toBe(true);
  });

  it("accepts a FILLED honeypot so the server action can drop it silently", () => {
    const result = contactSchema.safeParse({ ...validBase, company: "bot-was-here" });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.company).toBe("bot-was-here");
    }
  });

  it("rejects names shorter than 2 characters", () => {
    const result = contactSchema.safeParse({ ...validBase, name: "A" });
    expect(result.success).toBe(false);
  });

  it("rejects invalid emails", () => {
    const result = contactSchema.safeParse({ ...validBase, email: "not-an-email" });
    expect(result.success).toBe(false);
  });

  it("rejects short subjects", () => {
    const result = contactSchema.safeParse({ ...validBase, subject: "Hi" });
    expect(result.success).toBe(false);
  });

  it("rejects messages shorter than 20 characters", () => {
    const result = contactSchema.safeParse({ ...validBase, message: "too short" });
    expect(result.success).toBe(false);
  });

  it("rejects messages longer than 5000 characters", () => {
    const result = contactSchema.safeParse({ ...validBase, message: "x".repeat(5001) });
    expect(result.success).toBe(false);
  });
});
