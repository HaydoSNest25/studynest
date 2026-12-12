import { describe, expect, it } from "vitest";
import { isValidAbn, normaliseAbn } from "./abn";

describe("ABN check", () => {
  it("accepts real ABNs with or without spaces", () => {
    expect(isValidAbn("85 693 700 364")).toBe(true); // StudyNest
    expect(isValidAbn("51824753556")).toBe(true); // ATO's own example
  });
  it("rejects typos and the wrong length", () => {
    expect(isValidAbn("85 693 700 365")).toBe(false);
    expect(isValidAbn("1234567890")).toBe(false);
    expect(isValidAbn("abc")).toBe(false);
  });
  it("normalises spacing", () => expect(normaliseAbn("85-693 700 364")).toBe("85693700364"));
});
