import { describe, expect, it } from "vitest";
import { authErrorMessage } from "./messages";

describe("authErrorMessage", () => {
  it("translates known codes", () => {
    expect(authErrorMessage({ code: "INVALID_EMAIL_OR_PASSWORD" })).toMatch(/don't match/);
  });
  it("explains rate limits", () => {
    expect(authErrorMessage({ status: 429 })).toMatch(/Too many attempts/);
  });
  it("never shows unknown internal messages", () => {
    expect(authErrorMessage({ code: "SOMETHING_ODD", message: "db exploded at host x" })).toBe(
      "Something went wrong. Please try again.",
    );
  });
});
