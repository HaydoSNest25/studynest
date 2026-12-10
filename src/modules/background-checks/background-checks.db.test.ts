import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { auditLog, hostBackgroundChecks, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import {
  addYears,
  assertChecksClear,
  BackgroundCheckError,
  listBackgroundChecks,
  manualCheckSchema,
  recordManualCheck,
  summariseChecks,
  withdrawCheck,
} from "./background-checks";

let db: Database;
let close: () => Promise<void>;
const staff = { id: "staff1", roles: ["staff"] as const };
const now = new Date("2027-03-01T00:00:00Z");
const input = (o: Record<string, string>) => manualCheckSchema.parse({ subjectIsHost: "yes", checkedOn: "2027-02-01", outcome: "clear", ...o });

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  for (const id of ["host1", "staff1"]) await db.insert(users).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
});
afterAll(async () => close());

describe("dates", () => {
  it("adds whole years, rolling 29 February back a day", () => {
    expect(addYears("2027-02-01", 3)).toBe("2030-02-01");
    expect(addYears("2028-02-29", 3)).toBe("2031-02-28");
  });
});

describe("household summary", () => {
  const c = (subjectName: string, subjectIsHost: boolean, status: "clear" | "needs_review" | "requested", expiresOn: string | null) => ({
    subjectName,
    subjectIsHost,
    status,
    expiresOn,
  });
  it("is clear only when the host and every other adult are covered", () => {
    expect(summariseChecks([], 1, now)).toMatchObject({ state: "incomplete", covered: 0, required: 1, hostCovered: false });
    expect(summariseChecks([c("Ann", true, "clear", "2030-01-01")], 1, now)).toMatchObject({ state: "clear", until: "2030-01-01" });
    expect(summariseChecks([c("Ann", true, "clear", "2030-01-01")], 2, now)).toMatchObject({ state: "incomplete", covered: 1, required: 2 });
    expect(summariseChecks([c("Ann", true, "clear", "2030-01-01"), c("Bo", false, "clear", "2029-06-01")], 2, now)).toMatchObject({ state: "clear", until: "2029-06-01" });
    // The same other adult twice counts once.
    expect(summariseChecks([c("Ann", true, "clear", "2030-01-01"), c("Bo", false, "clear", "2029-06-01"), c(" bo ", false, "clear", "2029-07-01")], 3, now)).toMatchObject({ state: "incomplete", covered: 2 });
    // Two adults, but only the other adult is checked: the host is still needed.
    expect(summariseChecks([c("Bo", false, "clear", "2029-06-01"), c("Cy", false, "clear", "2029-06-01")], 2, now)).toMatchObject({ state: "incomplete", hostCovered: false });
  });
  it("flags review, expiry and renewal", () => {
    expect(summariseChecks([c("Ann", true, "clear", "2030-01-01"), c("Bo", false, "needs_review", null)], 2, now)).toEqual({ state: "needs_review" });
    expect(summariseChecks([c("Ann", true, "clear", "2027-02-01")], 1, now)).toMatchObject({ state: "incomplete", expiredOn: "2027-02-01" });
    expect(summariseChecks([c("Ann", true, "clear", "2027-04-01")], 1, now)).toMatchObject({ state: "clear", expiringSoon: true });
    expect(summariseChecks([c("Ann", true, "requested", null)], 1, now)).toMatchObject({ state: "incomplete", pending: true });
  });
});

describe("recording checks", () => {
  it("needs a note when a check needs review, and rejects future or stale certificates", async () => {
    expect(manualCheckSchema.safeParse({ subjectName: "Ann Host", subjectIsHost: "yes", checkedOn: "2027-02-01", outcome: "needs_review" }).success).toBe(false);
    await expect(recordManualCheck(db, staff, "host1", input({ subjectName: "Ann Host", checkedOn: "2027-03-02" }), now)).rejects.toThrow(/future/);
    await expect(recordManualCheck(db, staff, "host1", input({ subjectName: "Ann Host", checkedOn: "2024-02-01" }), now)).rejects.toThrow(/more than 3 years/);
    await expect(recordManualCheck(db, { id: "host1", roles: ["host"] }, "host1", input({ subjectName: "Ann Host" }), now)).rejects.toThrow(BackgroundCheckError);
  });

  it("records a clear check with its expiry, audited, and gates rooms going live", async () => {
    await expect(assertChecksClear(db, "host1", 1, now)).rejects.toThrow(/0 of 1 done, including the host/);
    const row = await recordManualCheck(db, staff, "host1", input({ subjectName: "Ann Host" }), now);
    expect(row).toMatchObject({ provider: "manual", status: "clear", expiresOn: "2030-02-01", recordedBy: "staff1" });
    await expect(assertChecksClear(db, "host1", 1, now)).resolves.toBeUndefined();
    await expect(assertChecksClear(db, "host1", 2, now)).rejects.toThrow(/1 of 2 done/);
    const log = await db.select().from(auditLog).where(eq(auditLog.action, "background_check.recorded"));
    expect(log[0]).toMatchObject({ entityId: "host1", details: { checkId: row.id, outcome: "clear", subjectIsHost: true } });
  });

  it("withdraws a check without deleting it", async () => {
    const [row] = await listBackgroundChecks(db, "host1");
    await withdrawCheck(db, staff, row!.id);
    expect(await listBackgroundChecks(db, "host1")).toEqual([]);
    expect((await db.select().from(hostBackgroundChecks)).length).toBe(1);
    await expect(withdrawCheck(db, staff, row!.id)).rejects.toThrow(/already/);
  });

  it("refuses an impossible clear record at the database too", async () => {
    await expect(
      db.insert(hostBackgroundChecks).values({ hostId: "host1", subjectName: "Ann Host", subjectIsHost: true, provider: "manual", status: "clear" }),
    ).rejects.toThrow();
  });
});
