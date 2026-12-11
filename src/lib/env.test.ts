import { describe, expect, it } from "vitest";
import { authEnv, isValidAbn, parseEnv } from "./env";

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

  it("reads the visitor IP from x-forwarded-for by default, with no trusted proxies", () => {
    const env = authEnv(parseEnv({ ...base, BETTER_AUTH_URL: "http://localhost:3000" }));
    expect(env.ipAddress).toEqual({ headers: ["x-forwarded-for"] });
  });

  it("accepts a custom IP header and trusted proxy ranges", () => {
    const env = authEnv(
      parseEnv({
        ...base,
        BETTER_AUTH_URL: "http://localhost:3000",
        AUTH_IP_HEADER: "X-Real-IP",
        AUTH_TRUSTED_PROXIES: "10.0.1.0/24, 172.16.0.5,2001:db8::/48",
      }),
    );
    expect(env.ipAddress).toEqual({
      headers: ["x-real-ip"],
      trustedProxies: ["10.0.1.0/24", "172.16.0.5", "2001:db8::/48"],
    });
  });

  it("rejects trusted proxies that are not IPs or ranges", () => {
    for (const bad of ["everything", "10.0.0.0/33", "10.0.0.1/8/1", "::1/129"]) {
      expect(() => parseEnv({ AUTH_TRUSTED_PROXIES: bad })).toThrow(/AUTH_TRUSTED_PROXIES/);
    }
  });

  it("accepts Stripe test keys and refuses live keys", () => {
    expect(parseEnv({ STRIPE_SECRET_KEY: "sk_test_abc123" }).STRIPE_SECRET_KEY).toBe("sk_test_abc123");
    expect(parseEnv({ STRIPE_SECRET_KEY: "rk_test_abc123" }).STRIPE_SECRET_KEY).toBe("rk_test_abc123");
    for (const bad of ["sk_live_abc123", "rk_live_abc123", "pk_test_abc123", "sk_test_"]) {
      expect(() => parseEnv({ STRIPE_SECRET_KEY: bad })).toThrow(/STRIPE_SECRET_KEY/);
    }
  });
});

describe("business details and keys", () => {
  it("checks ABNs with the ATO's checksum", () => {
    expect(isValidAbn("51824753556")).toBe(true);
    expect(isValidAbn("51824753557")).toBe(false);
    expect(isValidAbn("123")).toBe(false);
    expect(parseEnv({ BUSINESS_ABN: "51 824 753 556" }).BUSINESS_ABN).toBe("51824753556");
    expect(() => parseEnv({ BUSINESS_ABN: "12 345 678 901" })).toThrow(/BUSINESS_ABN/);
    expect(parseEnv({}).BUSINESS_LEGAL_NAME).toBe("StudyNest Pty Ltd");
  });

  it("forgives spaces pasted around keys but still refuses live Stripe keys", () => {
    expect(parseEnv({ STRIPE_SECRET_KEY: " sk_test_abc123\n" }).STRIPE_SECRET_KEY).toBe("sk_test_abc123");
    expect(() => parseEnv({ STRIPE_SECRET_KEY: "sk_live_abc123" })).toThrow(/STRIPE_SECRET_KEY/);
    expect(() => parseEnv({ STRIPE_SECRET_KEY: "pk_test_abc123" })).toThrow(/STRIPE_SECRET_KEY/);
  });
});
