import { describe, expect, it } from "vitest";
import { shortStayRule, stateAgreementNote } from "./state-rules";

describe("state rules", () => {
  it("asks for a short-stay number in NSW and WA only (and NSW when the postcode is unknown)", () => {
    expect(shortStayRule("2650")?.state).toBe("NSW");
    expect(shortStayRule("6000")?.state).toBe("WA");
    expect(shortStayRule(null)?.state).toBe("NSW");
    expect(shortStayRule("3000")).toBeNull();
    expect(shortStayRule("4000")).toBeNull();
    expect(shortStayRule("2600")).toBeNull();
  });
  it("checks the number format for each state", () => {
    expect(shortStayRule("2650")!.pattern.test("PID-STRA-12345")).toBe(true);
    expect(shortStayRule("2650")!.pattern.test("STRA6000ABC")).toBe(false);
    expect(shortStayRule("6000")!.pattern.test("STRA6000ABC123")).toBe(true);
  });
  it("adds the ACT occupancy note only in the ACT", () => {
    expect(stateAgreementNote("2600")).toMatch(/Occupancy Principles/);
    expect(stateAgreementNote("2650")).toBeNull();
  });
});
