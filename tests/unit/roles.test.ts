import { describe, expect, it } from "vitest";
import {
  PERMISSIONS,
  ROLES,
  ROLE_RANK,
  hasMinimumRole,
  hasPermission,
  hasRole,
  type Role,
} from "@/modules/auth/roles";

const subject = (role: Role) => ({ role });

describe("role hierarchy", () => {
  it("orders STUDENT lowest and SUPER_ADMIN highest", () => {
    expect(ROLE_RANK.STUDENT).toBe(0);
    expect(ROLE_RANK.SUPER_ADMIN).toBe(ROLES.length - 1);
    for (let i = 1; i < ROLES.length; i++) {
      expect(ROLE_RANK[ROLES[i] as Role]).toBeGreaterThan(ROLE_RANK[ROLES[i - 1] as Role]);
    }
  });
});

describe("hasRole (exact match)", () => {
  it("matches the same role", () => {
    expect(hasRole(subject("ADMIN"), "ADMIN")).toBe(true);
  });

  it("does not match a different role", () => {
    expect(hasRole(subject("STUDENT"), "ADMIN")).toBe(false);
  });

  it("rejects null/undefined subjects", () => {
    expect(hasRole(null, "STUDENT")).toBe(false);
    expect(hasRole(undefined, "STUDENT")).toBe(false);
  });
});

describe("hasMinimumRole (hierarchy check)", () => {
  it("allows equal rank", () => {
    expect(hasMinimumRole(subject("ADMIN"), "ADMIN")).toBe(true);
  });

  it("allows higher rank", () => {
    expect(hasMinimumRole(subject("SUPER_ADMIN"), "ADMIN")).toBe(true);
  });

  it("denies lower rank", () => {
    expect(hasMinimumRole(subject("INSTRUCTOR"), "ADMIN")).toBe(false);
    expect(hasMinimumRole(subject("STUDENT"), "MEMBER")).toBe(false);
  });

  it("rejects missing subjects", () => {
    expect(hasMinimumRole(null, "STUDENT")).toBe(false);
  });
});

describe("hasPermission (explicit allow-list)", () => {
  it("denies admin area access to students", () => {
    expect(hasPermission(subject("STUDENT"), "platform:access")).toBe(false);
  });

  it("denies admin area access to instructors — instructors cannot reach admin features", () => {
    expect(hasPermission(subject("INSTRUCTOR"), "platform:access")).toBe(false);
    expect(hasPermission(subject("INSTRUCTOR"), "audit-logs:read")).toBe(false);
    expect(hasPermission(subject("INSTRUCTOR"), "users:promote")).toBe(false);
  });

  it("allows instructors to manage courses only", () => {
    expect(hasPermission(subject("INSTRUCTOR"), "courses:manage")).toBe(true);
    expect(hasPermission(subject("INSTRUCTOR"), "students:manage")).toBe(false);
  });

  it("allows admins the admin area but not super-admin-only promotion", () => {
    expect(hasPermission(subject("ADMIN"), "platform:access")).toBe(true);
    expect(hasPermission(subject("ADMIN"), "users:promote")).toBe(false);
  });

  it("super admins pass every permission", () => {
    for (const permission of Object.keys(PERMISSIONS)) {
      expect(hasPermission(subject("SUPER_ADMIN"), permission as keyof typeof PERMISSIONS)).toBe(
        true,
      );
    }
  });

  it("rejects missing subjects", () => {
    expect(hasPermission(null, "platform:access")).toBe(false);
    expect(hasPermission(undefined, "platform:access")).toBe(false);
  });
});
