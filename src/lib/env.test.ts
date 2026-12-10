import { describe, expect, it } from "vitest";
import { authEnv, parseEnv } from "./env";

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

describe("authEnv", () => {
  const base = {
    DATABASE_URL: "postgres://u:p@localhost:5432/db",
    BETTER_AUTH_SECRET: "x".repeat(32),
    EMAIL_FROM: "StudyNest <no-reply@mail.studynest.au>",
  };

  it("names missing settings", () => {
    expect(() => authEnv(parseEnv({}))).toThrow(/DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL, EMAIL_FROM/);
  });

  it("prints emails to the console only on localhost", () => {
    expect(authEnv(parseEnv({ ...base, BETTER_AUTH_URL: "http://localhost:3000" })).email.transport).toBe("console");
    expect(() => authEnv(parseEnv({ ...base, BETTER_AUTH_URL: "https://studynest.au" }))).toThrow(/RESEND_API_KEY/);
  });

  it("requires https on a real domain", () => {
    expect(() => authEnv(parseEnv({ ...base, BETTER_AUTH_URL: "http://studynest.au", RESEND_API_KEY: "re_x" }))).toThrow(/https/);
  });

  it("uses Resend when a key is set", () => {
    const env = authEnv(parseEnv({ ...base, BETTER_AUTH_URL: "https://studynest.au", RESEND_API_KEY: "re_abc" }));
    expect(env.email).toEqual({ transport: "resend", apiKey: "re_abc" });
  });

  it("rejects a short secret", () => {
    expect(() => parseEnv({ BETTER_AUTH_SECRET: "short" })).toThrow(/BETTER_AUTH_SECRET/);
  });
});
