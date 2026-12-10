import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

describe("parseEnv", () => {
  it("accepts a minimal valid environment", () => {
    expect(parseEnv({ NODE_ENV: "test" }).NODE_ENV).toBe("test");
  });

  it("rejects a malformed database URL without echoing its value", () => {
    expect(() => parseEnv({ DATABASE_URL: "not-a-url-secret" })).toThrow(
      /DATABASE_URL/,
    );
    try {
      parseEnv({ DATABASE_URL: "not-a-url-secret" });
    } catch (e) {
      expect(String(e)).not.toContain("not-a-url-secret");
    }
  });
});
