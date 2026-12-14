import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy, realtimeConnectOrigin } from "@/lib/csp";

const NONCE = "dGVzdC1ub25jZS12YWx1ZQ==";

function directive(policy: string, name: string): string {
  const found = policy
    .split("; ")
    .find((part) => part === name || part.startsWith(`${name} `));
  return found ?? "";
}

describe("buildContentSecurityPolicy", () => {
  it("requires the request nonce for scripts in production", () => {
    const policy = buildContentSecurityPolicy({ nonce: NONCE, isDev: false });
    const script = directive(policy, "script-src");
    expect(script).toContain(`'nonce-${NONCE}'`);
    expect(script).toContain("'strict-dynamic'");
    expect(script).not.toContain("'unsafe-inline'");
    expect(script).not.toContain("'unsafe-eval'");
  });

  it("adds 'unsafe-eval' for React dev tooling only", () => {
    const dev = buildContentSecurityPolicy({ nonce: NONCE, isDev: true });
    expect(directive(dev, "script-src")).toContain("'unsafe-eval'");
    expect(directive(dev, "script-src")).toContain(`'nonce-${NONCE}'`);

    const prod = buildContentSecurityPolicy({ nonce: NONCE, isDev: false });
    expect(directive(prod, "script-src")).not.toContain("'unsafe-eval'");
  });

  it("allows inline styles only where nonces cannot apply", () => {
    const policy = buildContentSecurityPolicy({ nonce: NONCE, isDev: false });
    expect(directive(policy, "style-src-attr")).toBe("style-src-attr 'unsafe-inline'");
    expect(directive(policy, "style-src-elem")).toContain(`'nonce-${NONCE}'`);
    expect(directive(policy, "style-src-elem")).not.toContain("'unsafe-inline'");

    const dev = buildContentSecurityPolicy({ nonce: NONCE, isDev: true });
    expect(directive(dev, "style-src-elem")).toContain("'unsafe-inline'");
  });

  it("locks down framing, objects, base and forms", () => {
    const policy = buildContentSecurityPolicy({ nonce: NONCE, isDev: false });
    expect(directive(policy, "default-src")).toBe("default-src 'self'");
    expect(directive(policy, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive(policy, "object-src")).toBe("object-src 'none'");
    expect(directive(policy, "base-uri")).toBe("base-uri 'self'");
    expect(directive(policy, "form-action")).toBe("form-action 'self'");
  });

  it("allows the lesson video embed hosts", () => {
    const policy = buildContentSecurityPolicy({ nonce: NONCE, isDev: false });
    const frame = directive(policy, "frame-src");
    expect(frame).toContain("https://www.youtube-nocookie.com");
    expect(frame).toContain("https://player.vimeo.com");
  });

  it("only upgrades insecure requests over HTTPS deployments", () => {
    expect(buildContentSecurityPolicy({ nonce: NONCE, isDev: false })).toContain(
      "upgrade-insecure-requests",
    );
    expect(buildContentSecurityPolicy({ nonce: NONCE, isDev: true })).not.toContain(
      "upgrade-insecure-requests",
    );
  });

  it("adds the realtime WebSocket origin and dev sockets to connect-src", () => {
    const withRealtime = buildContentSecurityPolicy({
      nonce: NONCE,
      isDev: false,
      realtimeOrigin: "https://realtime.example.com",
    });
    expect(directive(withRealtime, "connect-src")).toContain("https://realtime.example.com");

    const without = buildContentSecurityPolicy({ nonce: NONCE, isDev: false });
    expect(directive(without, "connect-src")).toBe("connect-src 'self'");

    const dev = buildContentSecurityPolicy({ nonce: NONCE, isDev: true });
    expect(directive(dev, "connect-src")).toContain("ws:");
  });

  it("generates a different nonce source per nonce value", () => {
    const first = buildContentSecurityPolicy({ nonce: "bm9uY2UtMQ==", isDev: false });
    const second = buildContentSecurityPolicy({ nonce: "bm9uY2UtMg==", isDev: false });
    expect(first).not.toBe(second);
  });
});

describe("realtimeConnectOrigin", () => {
  it("returns the origin for a valid URL", () => {
    expect(realtimeConnectOrigin("https://realtime.example.com/socket?x=1")).toBe(
      "https://realtime.example.com",
    );
  });

  it("returns null when unset or invalid", () => {
    expect(realtimeConnectOrigin(undefined)).toBeNull();
    expect(realtimeConnectOrigin("not a url")).toBeNull();
  });
});
