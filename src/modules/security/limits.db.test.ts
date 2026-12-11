import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { resetAndMigrate } from "../../../tests/db-setup";
import { allow, enforce, LIMITS, RateLimitError } from "./limits";

let db: Database;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await resetAndMigrate()));
afterAll(async () => close());

describe("action limits", () => {
  it("allows up to the limit, then refuses until the next window", async () => {
    const t = new Date("2027-02-01T10:00:00Z");
    for (let i = 0; i < LIMITS.problem.max; i++) expect(await allow(db, "problem", "u1", t)).toBe(true);
    expect(await allow(db, "problem", "u1", t)).toBe(false);
    expect(await allow(db, "problem", "u2", t)).toBe(true); // other people unaffected
    expect(await allow(db, "problem", "u1", new Date(t.getTime() + 60 * 60 * 1000))).toBe(true);
  });

  it("throws the caller's own error with a friendly message", async () => {
    const t = new Date("2027-02-01T10:00:00Z");
    for (let i = 0; i < LIMITS.offer.max; i++) await enforce(db, "offer", "h1", undefined, t);
    await expect(enforce(db, "offer", "h1", undefined, t)).rejects.toBeInstanceOf(RateLimitError);
    class MyError extends Error {}
    await expect(enforce(db, "offer", "h1", (m) => new MyError(m), t)).rejects.toThrow(/offers today/);
  });

  it("counts many requests at once exactly", async () => {
    const t = new Date("2027-02-01T10:00:00Z");
    const results = await Promise.all(Array.from({ length: 20 }, () => allow(db, "contact", "10.0.0.1", t)));
    expect(results.filter(Boolean)).toHaveLength(LIMITS.contact.max);
  });
});
