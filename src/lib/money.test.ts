import { describe, expect, it } from "vitest";
import { applyRate, formatAud, splitManagementFee } from "./money";

describe("applyRate", () => {
  it("applies a basis-point rate exactly", () => {
    expect(applyRate(100_000, 1300)).toBe(13_000); // 13% of $1,000.00
  });

  it("rounds half up to the nearest cent", () => {
    expect(applyRate(5, 1000)).toBe(1); // 0.5c -> 1c
    expect(applyRate(4, 1000)).toBe(0); // 0.4c -> 0c
    expect(applyRate(33_333, 1300)).toBe(4_333); // 4333.29c -> 4333c
  });

  it("handles zero amounts and zero rates", () => {
    expect(applyRate(0, 1300)).toBe(0);
    expect(applyRate(50_000, 0)).toBe(0);
  });

  it("rejects fractional, negative or out-of-range inputs", () => {
    expect(() => applyRate(10.5, 1300)).toThrow(RangeError);
    expect(() => applyRate(-1, 1300)).toThrow(RangeError);
    expect(() => applyRate(100, -5)).toThrow(RangeError);
    expect(() => applyRate(100, 10_001)).toThrow(RangeError);
    expect(() => applyRate(Number.MAX_SAFE_INTEGER, 1300)).toThrow(RangeError);
  });
});

describe("splitManagementFee", () => {
  it("fee and host share always sum to the gross amount", () => {
    for (const gross of [0, 1, 99, 12_345, 33_333, 2_500_00]) {
      const { fee, hostShare } = splitManagementFee(gross, 1300);
      expect(fee + hostShare).toBe(gross);
    }
  });
});

describe("formatAud", () => {
  it("formats cents as Australian dollars", () => {
    expect(formatAud(123_456)).toBe("$1,234.56");
    expect(formatAud(0)).toBe("$0.00");
  });
});
