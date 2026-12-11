import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { auditLog, sessions, users } from "@/db/schema";
import { submitEnquiry } from "@/modules/enquiries/enquiries";
import { getCommercialSetting } from "@/modules/settings/commercial-settings";
import { grantRole } from "@/modules/auth/roles";
import { resetAndMigrate } from "../../../tests/db-setup";
import {
  AdminError,
  changeRole,
  claimOwnership,
  ownerCount,
  dashboardCounts,
  listActivity,
  listEnquiries,
  listUsers,
  scheduleSettingChange,
  setEnquiryStatus,
  setUserStatus,
  settingChangeSchema,
} from "./admin";

let db: Database;
let close: () => Promise<void>;

async function makeUser(id: string, email: string) {
  await db.insert(users).values({ id, name: id, email, emailVerified: true });
}

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  await makeUser("boss", "boss@example.com");
  await makeUser("host1", "host1@example.com");
  await grantRole(db, { userId: "boss", role: "admin", grantedBy: null, via: "test" });
  await grantRole(db, { userId: "host1", role: "host", grantedBy: null, via: "test" });
});
afterAll(async () => close());

const actions = async (entityId: string) =>
  (await db.select({ a: auditLog.action }).from(auditLog).where(eq(auditLog.entityId, entityId))).map((r) => r.a);

describe("enquiries inbox", () => {
  it("lists and updates enquiries with an audit record", async () => {
    await submitEnquiry(db, { topic: "hosting", name: "Kim", email: "kim@example.com", message: "Interested in hosting." });
    const [first] = await listEnquiries(db, "new");
    expect(first!.name).toBe("Kim");
    await setEnquiryStatus(db, { id: first!.id, status: "closed", actorId: "boss" });
    expect(await listEnquiries(db, "new")).toHaveLength(0);
    expect(await actions(String(first!.id))).toContain("enquiry.status_changed");
  });
});

describe("users", () => {
  it("finds people by name or email, with roles", async () => {
    const found = await listUsers(db, "HOST1");
    expect(found.map((u) => [u.email, u.roles])).toEqual([["host1@example.com", ["host"]]]);
    expect(await listUsers(db, "%")).toHaveLength(0); // wildcards are treated as text
  });

  it("suspending someone signs them out everywhere", async () => {
    await db.insert(sessions).values({ id: "s1", userId: "host1", token: "t1", expiresAt: new Date(Date.now() + 1e7) });
    await setUserStatus(db, { userId: "host1", status: "suspended", actorId: "boss" });
    expect(await db.select().from(sessions).where(eq(sessions.userId, "host1"))).toHaveLength(0);
    expect(await actions("host1")).toContain("user.status_changed");
    await setUserStatus(db, { userId: "host1", status: "active", actorId: "boss" });
  });

  it("stops admins locking themselves out", async () => {
    await expect(setUserStatus(db, { userId: "boss", status: "suspended", actorId: "boss" })).rejects.toThrow(AdminError);
    await expect(changeRole(db, { userId: "boss", role: "admin", action: "revoke", actorId: "host1" })).rejects.toThrow(/Only an admin/);
  });

  it("owner levels: claim once, only owners manage admins, owners are protected", async () => {
    // Before anyone claims it, admins can't make other admins.
    await expect(changeRole(db, { userId: "host1", role: "admin", action: "grant", actorId: "boss" })).rejects.toThrow(/Only an owner/);
    expect(await ownerCount(db)).toBe(0);
    await claimOwnership(db, "boss");
    expect(await ownerCount(db)).toBe(1);
    await expect(claimOwnership(db, "boss")).rejects.toThrow(/already has an owner/);
    await expect(changeRole(db, { userId: "boss", role: "admin", action: "revoke", actorId: "boss" })).rejects.toThrow(/your own/);
    await expect(changeRole(db, { userId: "boss", role: "owner", action: "revoke", actorId: "boss" })).rejects.toThrow(/your own owner/);
    // The owner makes host1 an admin; that admin can't touch the owner or make admins.
    expect(await changeRole(db, { userId: "host1", role: "admin", action: "grant", actorId: "boss" })).toEqual(["admin", "host"]);
    await expect(changeRole(db, { userId: "boss", role: "staff", action: "grant", actorId: "host1" })).rejects.toThrow(/owner's account/);
    await expect(setUserStatus(db, { userId: "boss", status: "suspended", actorId: "host1" })).rejects.toThrow(/owner's account/);
    await expect(changeRole(db, { userId: "host1", role: "owner", action: "grant", actorId: "host1" })).rejects.toThrow(/Only an owner/);
    // Granting owner also grants admin; the last owner can't be removed.
    expect(await changeRole(db, { userId: "host1", role: "owner", action: "grant", actorId: "boss" })).toEqual(["admin", "host", "owner"]);
    await expect(changeRole(db, { userId: "host1", role: "admin", action: "revoke", actorId: "boss" })).rejects.toThrow(/owner role first/);
    expect(await changeRole(db, { userId: "host1", role: "owner", action: "revoke", actorId: "boss" })).toEqual(["admin", "host"]);
    expect(await changeRole(db, { userId: "host1", role: "admin", action: "revoke", actorId: "boss" })).toEqual(["host"]);
    await expect(changeRole(db, { userId: "boss", role: "owner", action: "revoke", actorId: "boss" })).rejects.toThrow(/your own owner/);
  });

  it("grants and revokes roles, recording who did it", async () => {
    expect(await changeRole(db, { userId: "host1", role: "staff", action: "grant", actorId: "boss" })).toEqual(["host", "staff"]);
    expect(await changeRole(db, { userId: "host1", role: "staff", action: "revoke", actorId: "boss" })).toEqual(["host"]);
    const log = await db.select().from(auditLog).where(eq(auditLog.action, "role.revoked"));
    expect(log[0]).toMatchObject({ actorUserId: "boss", entityId: "host1" });
  });
});

describe("fee settings", () => {
  it("reads percentages safely", () => {
    const ok = settingChangeSchema.parse({ key: "management_fee_bps", percent: "12.5", effectiveFrom: "2027-07-01", reason: "Launch pricing" });
    expect(ok.percent).toBe(1250);
    expect(settingChangeSchema.safeParse({ key: "management_fee_bps", percent: "101", effectiveFrom: "2027-07-01", reason: "Too high" }).success).toBe(false);
    expect(settingChangeSchema.safeParse({ key: "management_fee_bps", percent: "abc", effectiveFrom: "2027-07-01", reason: "Not a number" }).success).toBe(false);
  });

  it("schedules a future change without touching history, and refuses backdating", async () => {
    const start = new Date("2027-07-01T00:00:00+10:00");
    await scheduleSettingChange(db, { key: "management_fee_bps", valueBps: 1250, effectiveFrom: start, reason: "Launch pricing", actorId: "boss" });
    expect(await getCommercialSetting(db, "management_fee_bps", new Date("2027-06-30T12:00:00Z"))).toBe(1300);
    expect(await getCommercialSetting(db, "management_fee_bps", new Date("2027-07-02T00:00:00Z"))).toBe(1250);
    await expect(
      scheduleSettingChange(db, { key: "management_fee_bps", valueBps: 1000, effectiveFrom: new Date("2020-01-01"), reason: "Backdate", actorId: "boss" }),
    ).rejects.toThrow(/past/);
    await expect(
      scheduleSettingChange(db, { key: "management_fee_bps", valueBps: 1100, effectiveFrom: start, reason: "Duplicate", actorId: "boss" }),
    ).rejects.toThrow(/already a change/);
  });
});

describe("overview", () => {
  it("counts and lists activity newest first", async () => {
    const counts = await dashboardCounts(db);
    expect(counts).toMatchObject({ users: 2, hosts: 1, students: 0, newEnquiries: 0 });
    const activity = await listActivity(db);
    expect(activity[0]!.id).toBeGreaterThan(activity.at(-1)!.id);
    expect(activity.find((a) => a.action === "setting.scheduled")?.actorName).toBe("boss");
  });
});
