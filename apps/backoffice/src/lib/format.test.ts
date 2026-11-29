import { describe, expect, it } from "vitest";
import { dateTime, peso, ratioPct, toCentavos } from "./format";

describe("money helpers (scenario \"Money helpers\")", () => {
  it("displays integer-centavo strings as pesos", () => {
    expect(peso("15000000")).toBe("₱150,000.00");
    expect(peso("18912000")).toBe("₱189,120.00");
    expect(peso("525345")).toBe("₱5,253.45");
    expect(peso(null)).toBe("—");
  });

  it("converts peso entries to centavos without floating point", () => {
    expect(toCentavos("150000")).toBe("15000000");
    expect(toCentavos("150000.5")).toBe("15000050");
    expect(toCentavos("120000.50")).toBe("12000050");
    expect(toCentavos("150,000")).toBe("15000000");
    expect(toCentavos("0.1")).toBe("10");
  });

  it("rejects malformed, negative and zero entries", () => {
    for (const bad of ["1.234", "-5", "abc", "", "0", "0.00", "1e5", "12.3.4"]) expect(toCentavos(bad)).toBeNull();
  });

  it("formats ratios and times", () => {
    expect(ratioPct("0.2054")).toBe("20.54%");
    expect(ratioPct("0.4631")).toBe("46.31%");
    expect(ratioPct("1.0500")).toBe("105.00%");
    expect(dateTime("2026-11-28T02:00:00.000Z")).toMatch(/28.*Nov.*2026|Nov.*28.*2026/);
  });
});
