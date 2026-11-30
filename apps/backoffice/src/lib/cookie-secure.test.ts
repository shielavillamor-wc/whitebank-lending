import { describe, expect, it } from "vitest";
import { cookieSecure } from "./cookie-secure";

describe("cookieSecure", () => {
  it("is on when unset in production", () => {
    expect(cookieSecure({ NODE_ENV: "production" })).toBe(true);
  });

  it("is off when unset in development", () => {
    expect(cookieSecure({ NODE_ENV: "development" })).toBe(false);
  });

  it('is on for "true", even in development', () => {
    expect(cookieSecure({ COOKIE_SECURE: "true", NODE_ENV: "development" })).toBe(true);
  });

  it('is off only for exactly "false", even in production', () => {
    expect(cookieSecure({ COOKIE_SECURE: "false", NODE_ENV: "production" })).toBe(false);
  });

  it.each(["1", "yes", "TRUE ", "False", "0", "off", ""])("stays on for the invalid value %j", (value) => {
    expect(cookieSecure({ COOKIE_SECURE: value, NODE_ENV: "development" })).toBe(true);
  });
});
