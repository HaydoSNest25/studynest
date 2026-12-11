import { describe, expect, it } from "vitest";
import { stateFromPostcode } from "./au-states";

describe("stateFromPostcode", () => {
  it("knows each state, including the ACT pockets inside NSW ranges", () => {
    expect(stateFromPostcode("2650")).toBe("NSW");
    expect(stateFromPostcode("2600")).toBe("ACT");
    expect(stateFromPostcode("2913")).toBe("ACT");
    expect(stateFromPostcode("2620")).toBe("NSW");
    expect(stateFromPostcode("3000")).toBe("VIC");
    expect(stateFromPostcode("4870")).toBe("QLD");
    expect(stateFromPostcode("5000")).toBe("SA");
    expect(stateFromPostcode("6000")).toBe("WA");
    expect(stateFromPostcode("7000")).toBe("TAS");
    expect(stateFromPostcode("0800")).toBe("NT");
    expect(stateFromPostcode("0200")).toBe("ACT");
  });
  it("returns null for missing or odd postcodes", () => {
    expect(stateFromPostcode(null)).toBeNull();
    expect(stateFromPostcode("123")).toBeNull();
    expect(stateFromPostcode("0100")).toBeNull();
  });
});
