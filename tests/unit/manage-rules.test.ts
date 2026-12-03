import { describe, expect, it } from "vitest";
import {
  canManageTarget,
  isAdmin,
  isLastActiveSuperAdmin,
  type ManageableSubject,
} from "@/modules/auth/roles";

const subject = (id: string, role: ManageableSubject["role"]): ManageableSubject => ({ id, role });

describe("isAdmin", () => {
  it("is true for ADMIN and SUPER_ADMIN only", () => {
    expect(isAdmin({ role: "ADMIN" })).toBe(true);
    expect(isAdmin({ role: "SUPER_ADMIN" })).toBe(true);
    expect(isAdmin({ role: "MODERATOR" })).toBe(false);
    expect(isAdmin({ role: "STUDENT" })).toBe(false);
    expect(isAdmin(null)).toBe(false);
    expect(isAdmin(undefined)).toBe(false);
  });
});

describe("canManageTarget", () => {
  it("allows an admin to manage students", () => {
    expect(canManageTarget(subject("a", "ADMIN"), subject("t", "STUDENT"))).toBe(true);
  });

  it("allows a moderator to manage students and instructors", () => {
    expect(canManageTarget(subject("m", "MODERATOR"), subject("t", "STUDENT"))).toBe(true);
    expect(canManageTarget(subject("m", "MODERATOR"), subject("t", "INSTRUCTOR"))).toBe(true);
  });

  it("denies managing accounts of equal or higher rank", () => {
    expect(canManageTarget(subject("a", "ADMIN"), subject("t", "ADMIN"))).toBe(false);
    expect(canManageTarget(subject("a", "ADMIN"), subject("t", "SUPER_ADMIN"))).toBe(false);
    expect(canManageTarget(subject("m", "MODERATOR"), subject("t", "MODERATOR"))).toBe(false);
    expect(canManageTarget(subject("m", "MENTOR"), subject("t", "MODERATOR"))).toBe(false);
  });

  it("denies self-management", () => {
    expect(canManageTarget(subject("same", "ADMIN"), subject("same", "STUDENT"))).toBe(false);
    expect(canManageTarget(subject("same", "SUPER_ADMIN"), subject("same", "STUDENT"))).toBe(false);
  });

  it("denies null/undefined subjects", () => {
    expect(canManageTarget(null, subject("t", "STUDENT"))).toBe(false);
    expect(canManageTarget(subject("a", "ADMIN"), undefined)).toBe(false);
  });

  it("denies students managing anyone (incl. other students)", () => {
    expect(canManageTarget(subject("s", "STUDENT"), subject("t", "STUDENT"))).toBe(false);
    expect(canManageTarget(subject("s", "STUDENT"), subject("t", "MEMBER"))).toBe(false);
  });
});

describe("isLastActiveSuperAdmin", () => {
  it("protects the last active super admin", () => {
    expect(isLastActiveSuperAdmin(1)).toBe(true);
    expect(isLastActiveSuperAdmin(2)).toBe(false);
    expect(isLastActiveSuperAdmin(0)).toBe(true);
  });
});
