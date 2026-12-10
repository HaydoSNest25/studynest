import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { resetAndMigrate } from "../../../tests/db-setup";
import { createAuth, type Auth } from "./auth";

// Login rate limits count attempts per visitor IP. Behind a proxy the IP comes
// from a header, and only the addresses added by our own proxies can be trusted.
let db: Database;
let close: () => Promise<void>;
let auth: Auth;
const PROXY = "10.0.0.1";

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  auth = createAuth({
    db,
    config: {
      secret: "test-secret-at-least-32-characters-long!!",
      baseUrl: "http://localhost:3000",
      ipAddress: { headers: ["x-forwarded-for"], trustedProxies: [PROXY] },
    },
    sendEmail: async () => {},
  });
});
afterAll(async () => close());

function signIn(forwardedFor: string) {
  return auth.handler(
    new Request("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3000", "x-forwarded-for": forwardedFor },
      body: JSON.stringify({ email: "nobody@example.com", password: "wrong password here" }),
    }),
  );
}

describe("sign-in rate limit behind a trusted proxy", () => {
  it("blocks the sixth attempt in a minute from one visitor, even if they fake an extra address", async () => {
    for (let i = 0; i < 5; i++) {
      // A visitor can put anything at the start of the header; our proxy adds the real address after it.
      const res = await signIn(`198.51.100.${i}, 203.0.113.7, ${PROXY}`);
      expect(res.status).toBe(401);
    }
    expect((await signIn(`192.0.2.99, 203.0.113.7, ${PROXY}`)).status).toBe(429);
  });

  it("keeps other visitors unaffected", async () => {
    expect((await signIn(`203.0.113.8, ${PROXY}`)).status).toBe(401);
  });
});
