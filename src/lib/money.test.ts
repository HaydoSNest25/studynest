import { describe, expect, it } from "vitest";
import { applyRate, formatAud, splitManagementFee, gstIncluded, parseAudToCents } from "./money";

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

describe("gstIncluded", () => {
  it("is one eleventh at 10%", () => {
    expect(gstIncluded(1100, 1000)).toBe(100);
    expect(gstIncluded(5990, 1000)).toBe(545); // 544.545... rounds to 545
    expect(gstIncluded(13000, 1000)).toBe(1182); // 1181.81...
  });
  it("is zero at a zero rate", () => expect(gstIncluded(5990, 0)).toBe(0));
  it("rejects floats and negatives", () => {
    expect(() => gstIncluded(10.5, 1000)).toThrow(RangeError);
    expect(() => gstIncluded(-1, 1000)).toThrow(RangeError);
  });
});

describe("parseAudToCents", () => {
  it("reads common ways of typing dollars", () => {
    expect(parseAudToCents("60")).toBe(6000);
    expect(parseAudToCents("59.9")).toBe(5990);
    expect(parseAudToCents("$1,234.50")).toBe(123450);
    expect(parseAudToCents(" 0.05 ")).toBe(5);
  });
  it("refuses anything else", () => {
    for (const bad of ["", "abc", "1.234", "-5", "1e3", "12,34.5x"]) expect(parseAudToCents(bad)).toBeNull();
  });
});
