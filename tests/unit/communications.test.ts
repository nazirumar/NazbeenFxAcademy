import { describe, expect, it } from "vitest";
import {
  escapeHtml,
  extractTemplateVariables,
  renderTemplate,
  renderTemplateHtml,
  validateTemplateVariables,
} from "@/modules/communications/templates";
import {
  createUnsubscribeToken,
  verifyUnsubscribeToken,
} from "@/modules/communications/unsubscribe-token";
import { audienceWhere } from "@/modules/communications/audience";
import { inferEventKey } from "@/modules/communications/email-log";
import { isOptionalEmailCategory } from "@/modules/communications/service";

const SECRET = "test-secret-at-least-32-characters-long";

describe("safe template rendering", () => {
  it("interpolates allowlisted variables only", () => {
    expect(renderTemplate("Hi {{name}}, {{actionUrl}}", { name: "Ada", actionUrl: "/dashboard" })).toBe(
      "Hi Ada, /dashboard",
    );
    expect(renderTemplate("{{unknown}} {{name}}", { name: "Ada" })).toBe(" Ada");
    expect(renderTemplate("Hi {{name}}", { name: null })).toBe("Hi ");
  });

  it("extracts and validates unknown variables", () => {
    expect(extractTemplateVariables("{{name}} {{subject}} {{ name }}")).toEqual(["name", "subject"]);
    expect(validateTemplateVariables("Hi {{name}}")).toEqual({ ok: true });
    expect(validateTemplateVariables("Hi {{name}} {{script}}")).toEqual({
      ok: false,
      unknown: ["script"],
    });
  });

  it("escapes HTML and never renders executable markup", () => {
    expect(escapeHtml('<img src=x onerror="alert(1)">')).toBe(
      "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;",
    );
    const html = renderTemplateHtml("Hi {{name}}\n<script>alert(1)</script>", {
      name: "<b>Ada</b>",
    });
    expect(html).toContain("&lt;b&gt;Ada&lt;/b&gt;");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain("<br/>");
  });
});

describe("signed unsubscribe tokens", () => {
  it("round-trips a payload and rejects tampered links", () => {
    const token = createUnsubscribeToken(
      { userId: "user-1", categories: ["promotional"], exp: 9_999_999_999_999 },
      SECRET,
    );
    expect(verifyUnsubscribeToken(token, SECRET)).toEqual({
      userId: "user-1",
      categories: ["promotional"],
      exp: 9_999_999_999_999,
    });
    expect(verifyUnsubscribeToken(`${token}x`, SECRET)).toBeNull();
    expect(verifyUnsubscribeToken(token, "different-secret-at-least-32-chars")).toBeNull();
  });

  it("rejects expired tokens", () => {
    const token = createUnsubscribeToken(
      { userId: "user-1", categories: ["all"], exp: 1_000 },
      SECRET,
    );
    expect(verifyUnsubscribeToken(token, SECRET, 2_000)).toBeNull();
  });
});

describe("audience filters & event classification", () => {
  it("maps audiences to server-side user filters", () => {
    expect(audienceWhere("STUDENTS")).toMatchObject({
      role: { in: ["STUDENT", "MEMBER"] },
      status: "ACTIVE",
    });
    expect(audienceWhere("COURSE_ENROLLEES", "course-1")).toMatchObject({
      enrollments: { some: { courseId: "course-1", status: "ACTIVE" } },
    });
    expect(audienceWhere("PLAN_MEMBERS", "plan-1")).toMatchObject({
      subscriptions: { some: { status: "ACTIVE", planId: "plan-1" } },
    });
  });

  it("classifies event keys and optional email categories", () => {
    expect(inferEventKey({ to: "a@b.com", subject: "Reset your password", text: "" })).toBe(
      "auth.password_reset",
    );
    expect(inferEventKey({ to: "a@b.com", subject: "Your week at Nazbeen Academy", text: "" })).toBe(
      "dashboard.weekly_digest",
    );
    expect(isOptionalEmailCategory("announcement")).toBe(true);
    expect(isOptionalEmailCategory("transactional")).toBe(false);
  });
});
