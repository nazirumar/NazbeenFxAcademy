import { describe, expect, it } from "vitest";
import {
  CONTACT_HONEYPOT_ACKNOWLEDGEMENT,
  contactSuccessMessage,
  isRoutableInbox,
  resolveContactInbox,
} from "@/modules/contact/inbox";
import { contactSchema } from "@/modules/contact/schemas";

describe("contact inbox resolution", () => {
  it("prefers the explicit env inbox", () => {
    expect(resolveContactInbox(["owner@academy.com", "support@academy.com"])).toBe(
      "owner@academy.com",
    );
  });

  it("falls back to the platform setting when the env value is empty", () => {
    expect(resolveContactInbox([undefined, "support@academy.com"])).toBe("support@academy.com");
  });

  it("never treats the sender identity or a placeholder domain as an inbox", () => {
    expect(isRoutableInbox("no-reply@nazbeen.academy")).toBe(true);
    expect(isRoutableInbox("support@nazbeen.example")).toBe(false);
    expect(isRoutableInbox("someone@example.com")).toBe(false);
    expect(isRoutableInbox("not-an-email")).toBe(false);
    expect(isRoutableInbox("")).toBe(false);
    expect(resolveContactInbox(["support@nazbeen.example", null])).toBeNull();
  });

  it("reports stored-but-not-alerted honestly", () => {
    const message = contactSuccessMessage("not_configured");
    expect(message).toContain("saved to the academy inbox");
    expect(message).not.toContain("emailed");
    expect(contactSuccessMessage("delivered")).toContain("notified by email");
    expect(contactSuccessMessage("failed")).toContain("could not be sent");
  });
});

describe("contact schema", () => {
  const valid = {
    name: "Ada Lovelace",
    email: "  ADA@Example.COM ",
    subject: "Courses & curriculum",
    message: "I would like to know when the next cohort starts, please.",
    company: "",
  };

  it("normalises email addresses and trims text", () => {
    const parsed = contactSchema.parse(valid);
    expect(parsed.email).toBe("ada@example.com");
    expect(parsed.name).toBe("Ada Lovelace");
  });

  it("rejects messages shorter than 20 characters", () => {
    const result = contactSchema.safeParse({ ...valid, message: "too short" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toContain("at least 20 characters");
    }
  });

  it("never claims a honeypot drop was stored", () => {
    expect(CONTACT_HONEYPOT_ACKNOWLEDGEMENT).not.toMatch(/inbox|saved|recorded|emailed/i);
  });

  it("accepts a filled honeypot so the action can drop it silently", () => {
    const result = contactSchema.safeParse({ ...valid, company: "spam-bot" });
    expect(result.success).toBe(true);
  });
});
