import { describe, expect, it } from "vitest";
import { fitsHousehold, householdBlocker, householdChoices } from "./gender-rules";

describe("same-gender households (D-055)", () => {
  it("lets hosts choose only households that include their own gender", () => {
    expect(householdChoices("woman")).toEqual(["anyone", "women", "women_non_binary"]);
    expect(householdChoices("non_binary")).toEqual(["anyone", "women_non_binary"]);
    expect(householdChoices("man")).toEqual(["anyone", "men"]);
    expect(householdChoices("self_described")).toEqual(["anyone"]);
    expect(householdChoices("prefer_not")).toEqual(["anyone"]);
    expect(householdChoices(null)).toEqual(["anyone"]);
  });

  it("decides who can apply", () => {
    expect(fitsHousehold("anyone", null)).toBe(true);
    expect(fitsHousehold("women", "woman")).toBe(true);
    expect(fitsHousehold("women", "non_binary")).toBe(false);
    expect(fitsHousehold("women_non_binary", "non_binary")).toBe(true);
    expect(fitsHousehold("men", "woman")).toBe(false);
    expect(fitsHousehold("women", null)).toBe(false);
  });

  it("explains kindly, and asks for gender only when it's missing", () => {
    expect(householdBlocker("anyone", null)).toBeNull();
    expect(householdBlocker("women", "man")).toContain("isn't available to you");
    expect(householdBlocker("women", null)).toContain("add your gender");
  });
});
