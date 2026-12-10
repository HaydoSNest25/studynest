import { describe, expect, it } from "vitest";
import { normaliseAccountNumber } from "./accounts";

describe("account numbers", () => {
  it("accepts the ways people type them", () => {
    for (const v of ["AC-1234567", "ac1234567", " 1234567 ", "AC 1234567"]) expect(normaliseAccountNumber(v)).toBe("AC-1234567");
    for (const v of ["123456", "AC-12345678", "jo@example.com"]) expect(normaliseAccountNumber(v)).toBeNull();
  });
});
