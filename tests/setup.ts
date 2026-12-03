import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { resetRateLimits } from "@/lib/rate-limit";

afterEach(() => {
  cleanup();
  resetRateLimits();
});

// Minimal valid environment so modules that validate env at import time
// (src/lib/env.ts) can be loaded in tests. Individual tests override inputs
// by calling parseEnv() with their own objects.
process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/test?schema=public";
process.env.AUTH_SECRET ??= "test-secret-value-used-only-by-the-test-suite-32chars";
