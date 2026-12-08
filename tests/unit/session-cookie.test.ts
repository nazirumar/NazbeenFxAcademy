import { describe, expect, it } from "vitest";
import {
  SESSION_COOKIE_BASE_NAMES,
  hasSessionCookie,
  isSessionCookieName,
  shouldUseSecureCookies,
} from "@/lib/session-cookie";

function jar(...names: string[]) {
  return { getAll: () => names.map((name) => ({ name, value: "x" })) };
}

describe("session cookie recognition", () => {
  it("knows the http and https base names", () => {
    for (const name of SESSION_COOKIE_BASE_NAMES) {
      expect(isSessionCookieName(name)).toBe(true);
    }
  });

  it("accepts the chunked variants Auth.js writes for large tokens", () => {
    expect(isSessionCookieName("authjs.session-token.0")).toBe(true);
    expect(isSessionCookieName("authjs.session-token.1")).toBe(true);
    expect(isSessionCookieName("__Secure-authjs.session-token.0")).toBe(true);
  });

  it("ignores other Auth.js cookies and look-alikes", () => {
    expect(isSessionCookieName("authjs.csrf-token")).toBe(false);
    expect(isSessionCookieName("authjs.callback-url")).toBe(false);
    expect(isSessionCookieName("authjs.session-tokenish")).toBe(false);
    expect(isSessionCookieName("authjs.session-token.abc")).toBe(false);
    expect(isSessionCookieName("__Host-authjs.session-token")).toBe(false);
  });

  it("reports presence from the whole jar", () => {
    expect(hasSessionCookie(jar())).toBe(false);
    expect(hasSessionCookie(jar("authjs.csrf-token", "authjs.callback-url"))).toBe(false);
    expect(hasSessionCookie(jar("authjs.csrf-token", "authjs.session-token"))).toBe(true);
    expect(hasSessionCookie(jar("__Secure-authjs.session-token.2"))).toBe(true);
  });
});

describe("secure session cookies", () => {
  it("follows the AUTH_URL scheme when one is configured", () => {
    expect(shouldUseSecureCookies("https://academy.example", "production")).toBe(true);
    expect(shouldUseSecureCookies("https://academy.example", "development")).toBe(true);
    // A production build served over plain HTTP (LAN IP) must keep plain
    // cookies, otherwise the browser drops them and sign-in silently fails.
    expect(shouldUseSecureCookies("http://192.168.1.20:3000", "production")).toBe(false);
    expect(shouldUseSecureCookies("http://localhost:3000", "production")).toBe(false);
  });

  it("falls back to the build environment without AUTH_URL", () => {
    expect(shouldUseSecureCookies(undefined, "production")).toBe(true);
    expect(shouldUseSecureCookies(undefined, "development")).toBe(false);
    expect(shouldUseSecureCookies(undefined, "test")).toBe(false);
  });
});
