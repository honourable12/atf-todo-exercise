import { describe, it, expect, beforeEach, vi } from "vitest";

const PLATFORM = {
  DATABASE_URL: "postgresql://u:p@h/db",
  JWT_SECRET: "dummy-jwt-secret-for-tests-0123456789",
  APP_SLUG: "demo",
};

describe("checkJwtSecret", () => {
  beforeEach(() => {
    Object.assign(process.env, PLATFORM);
    vi.resetModules();
  });

  it("refuses the example value and short secrets in production", async () => {
    const { checkJwtSecret } = await import("./env");
    expect(() => checkJwtSecret("change-me-dev-only", true)).toThrow(/placeholder/);
    expect(() => checkJwtSecret("short", true)).toThrow(/placeholder/);
    expect(checkJwtSecret("a-long-enough-random-secret-value", true)).toBe("a-long-enough-random-secret-value");
  });

  it("allows anything in development", async () => {
    const { checkJwtSecret } = await import("./env");
    expect(checkJwtSecret("change-me-dev-only", false)).toBe("change-me-dev-only");
  });
});
