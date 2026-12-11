import { describe, expect, it } from "vitest";
import { deidentifiedCsv, hourOf, pseudonym, scrubDetail, scrubPath } from "./deidentified-export";

describe("de-identified security export", () => {
  const key = Buffer.alloc(32, 7);

  it("gives the same code for the same value in one export, different codes with a new key", () => {
    expect(pseudonym(key, "addr", "203.0.113.5")).toBe(pseudonym(key, "addr", "203.0.113.5"));
    expect(pseudonym(key, "addr", "203.0.113.5")).not.toBe(pseudonym(key, "addr", "203.0.113.6"));
    expect(pseudonym(Buffer.alloc(32, 8), "addr", "203.0.113.5")).not.toBe(pseudonym(key, "addr", "203.0.113.5"));
    expect(pseudonym(key, "addr", null)).toBe("");
  });

  it("removes ids from paths and keeps only number/true-false details", () => {
    expect(scrubPath("/admin/hosts/AbCdEfGhIjKlMnOpQr?x=1")).toBe("/admin/hosts/:id");
    expect(scrubPath("/bookings/123")).toBe("/bookings/:id");
    expect(scrubPath("money")).toBe("money");
    expect(scrubDetail({ status: 429, browser: "Mozilla/5.0", account: "same", ok: true })).toBe("status=429; ok=true");
  });

  it("rounds times down to the hour", () => {
    expect(hourOf(new Date("2026-12-11T09:47:12.345Z"))).toBe("2026-12-11T09:00Z");
  });

  it("never contains the raw address, account id or browser", () => {
    const csv = deidentifiedCsv(
      [{ type: "sign_in_failed", ip: "203.0.113.5", userId: "user_secret_123", path: "/sign-in", detail: { browser: "Mozilla/5.0 Secret", status: 401 }, occurredAt: new Date("2026-12-11T09:47:00Z") }],
      key,
    );
    expect(csv).not.toContain("203.0.113.5");
    expect(csv).not.toContain("user_secret_123");
    expect(csv).not.toContain("Mozilla");
    expect(csv).toContain("Failed sign-in");
    expect(csv).toContain("status=401");
    expect(csv).toContain("2026-12-11T09:00Z");
  });
});
