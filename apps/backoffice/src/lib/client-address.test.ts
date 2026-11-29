import { describe, expect, it } from "vitest";
import { clientAddress } from "./client-address";

describe("clientAddress (scenario \"Client-supplied forwarded address is not trusted\")", () => {
  it("forwards nothing without a trusted proxy", () => {
    expect(clientAddress("198.51.100.7", 0)).toBeNull();
    expect(clientAddress("198.51.100.7, 203.0.113.10", 0)).toBeNull();
  });

  it("takes only the entry recorded by the outermost trusted proxy", () => {
    // Browser forged 198.51.100.7; the one trusted proxy appended the real address.
    expect(clientAddress("198.51.100.7, 203.0.113.10", 1)).toBe("203.0.113.10");
    expect(clientAddress("198.51.100.7, 203.0.113.10, 10.0.0.2", 2)).toBe("203.0.113.10");
    expect(clientAddress("2001:db8::1", 1)).toBe("2001:db8::1");
  });

  it("forwards nothing for short, empty or non-IP entries", () => {
    expect(clientAddress("203.0.113.10", 2)).toBeNull();
    expect(clientAddress("", 1)).toBeNull();
    expect(clientAddress("198.51.100.7, ", 1)).toBeNull();
    expect(clientAddress("not-an-ip", 1)).toBeNull();
    expect(clientAddress(null, 1)).toBeNull();
  });
});
