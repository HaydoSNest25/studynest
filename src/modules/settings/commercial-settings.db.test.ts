import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { auditLog, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { getCommercialSetting, scheduleCommercialSetting } from "./commercial-settings";

// Drizzle wraps database errors; the Postgres message is on `cause`.
async function dbError(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    const err = e as Error & { cause?: Error };
    return err.cause?.message ?? err.message;
  }
  throw new Error("expected the query to fail");
}

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
});
afterAll(async () => close());

describe("commercial settings", () => {
  it("seeds the briefing's starting values", async () => {
    expect(await getCommercialSetting(db, "management_fee_bps")).toBe(1300);
    expect(await getCommercialSetting(db, "gst_rate_bps")).toBe(1000);
  });

  it("uses the rate in force at the given date, keeping history", async () => {
    await scheduleCommercialSetting(db, {
      key: "management_fee_bps",
      valueBps: 1200,
      effectiveFrom: new Date("2027-07-01T00:00:00Z"),
      reason: "Test: future change",
    });
    expect(await getCommercialSetting(db, "management_fee_bps", new Date("2027-06-30T23:59:59Z"))).toBe(1300);
    expect(await getCommercialSetting(db, "management_fee_bps", new Date("2027-07-01T00:00:00Z"))).toBe(1200);
  });

  it("errors when no setting is in force yet", async () => {
    await expect(
      getCommercialSetting(db, "management_fee_bps", new Date("2020-01-01T00:00:00Z")),
    ).rejects.toThrow(/No management_fee_bps setting/);
  });

  it("rejects out-of-range values and blank reasons", async () => {
    const base = { key: "gst_rate_bps" as const, effectiveFrom: new Date("2030-01-01T00:00:00Z") };
    await expect(scheduleCommercialSetting(db, { ...base, valueBps: 10_001, reason: "x" })).rejects.toThrow();
    await expect(scheduleCommercialSetting(db, { ...base, valueBps: -1, reason: "x" })).rejects.toThrow();
    await expect(scheduleCommercialSetting(db, { ...base, valueBps: 1000, reason: "   " })).rejects.toThrow();
  });

  it("rejects two versions with the same key and start time", async () => {
    await expect(
      scheduleCommercialSetting(db, {
        key: "gst_rate_bps",
        valueBps: 1000,
        effectiveFrom: new Date("2026-12-10T00:00:00Z"),
        reason: "duplicate",
      }),
    ).rejects.toThrow();
  });

  it("cannot be edited or deleted, even with direct SQL", async () => {
    expect(await dbError(db.execute(sql`UPDATE commercial_settings SET value_bps = 0`))).toMatch(/append-only/);
    expect(await dbError(db.execute(sql`DELETE FROM commercial_settings`))).toMatch(/append-only/);
  });
});

describe("users and audit log", () => {
  it("treats emails case-insensitively and rejects malformed ones", async () => {
    await db.insert(users).values({ id: "u1", name: "Test Host", email: "Host@Example.com" });
    await expect(
      db.insert(users).values({ id: "u2", name: "Dup", email: "host@example.com" }),
    ).rejects.toThrow();
    await expect(
      db.insert(users).values({ id: "u3", name: "Bad", email: "not-an-email" }),
    ).rejects.toThrow();
  });

  it("audit log is append-only", async () => {
    await db.insert(auditLog).values({ actorUserId: "u1", action: "test.created", entityType: "test" });
    expect(await dbError(db.execute(sql`UPDATE audit_log SET action = 'x'`))).toMatch(/append-only/);
    expect(await dbError(db.execute(sql`DELETE FROM audit_log`))).toMatch(/append-only/);
  });
});
