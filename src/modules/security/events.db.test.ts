import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { resetAndMigrate } from "../../../tests/db-setup";
import { auditLog, staffPermissions, users } from "@/db/schema";
import type { Database } from "@/db/client";
import { blockIp, isBlocked, listSecurityEvents, recordSecurityEvent, securityAlerts, securityCounts, unblockIp } from "./events";
import { allowedPermissions, hasPermission, setPermissions } from "./permissions";

let db: Database;
let close: () => Promise<void>;
const now = new Date("2027-03-01T10:00:00Z");

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  for (const id of ["boss", "sam", "ann"]) await db.insert(users).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
});
afterAll(() => close());

describe("staff jobs", () => {
  const admin = { id: "boss", roles: ["admin" as const] };
  const staff = { id: "sam", roles: ["staff" as const] };
  it("admins can do everything; staff only what's ticked", async () => {
    expect(await hasPermission(db, admin, "money")).toBe(true);
    expect(await hasPermission(db, staff, "money")).toBe(false);
    await setPermissions(db, admin, "sam", ["hosts", "money", "made-up"]);
    expect(await hasPermission(db, staff, "money")).toBe(true);
    expect([...(await allowedPermissions(db, staff))].sort()).toEqual(["hosts", "money"]);
    expect(await hasPermission(db, { id: "ann", roles: ["host"] }, "hosts")).toBe(false);
    const log = await db.select().from(auditLog).where(eq(auditLog.action, "staff.permissions_changed"));
    expect(log).toHaveLength(1);
  });
  it("only an admin can change jobs, and an empty list removes them all", async () => {
    await expect(setPermissions(db, staff, "sam", [])).rejects.toThrow(/admin/);
    await setPermissions(db, admin, "sam", []);
    expect(await db.select().from(staffPermissions)).toEqual([]);
  });
});

describe("security monitor", () => {
  it("spots password guessing and stolen password lists from one address", async () => {
    for (let i = 0; i < 10; i++) await recordSecurityEvent(db, { type: "sign_in_failed", ip: "203.0.113.5", detail: { account: "same" } }, new Date(now.getTime() - i * 60_000));
    for (let i = 0; i < 6; i++) await recordSecurityEvent(db, { type: "sign_in_failed", ip: "198.51.100.7", detail: { account: `acct${i}` } }, new Date(now.getTime() - i * 60_000));
    const alerts = await securityAlerts(db, now);
    expect(alerts.find((a) => a.ip === "203.0.113.5")?.title).toBe("Password guessing");
    expect(alerts.find((a) => a.ip === "198.51.100.7")?.title).toMatch(/Many accounts/);
    expect((await securityCounts(db, now)).sign_in_failed).toBe(16);
  });
  it("flags repeated wrong codes and staff trying locked areas", async () => {
    for (let i = 0; i < 5; i++) await recordSecurityEvent(db, { type: "code_failed", userId: "ann" }, now);
    for (let i = 0; i < 3; i++) await recordSecurityEvent(db, { type: "permission_denied", userId: "sam", path: "money" }, now);
    const titles = (await securityAlerts(db, now)).map((a) => a.title);
    expect(titles).toContain("Repeated wrong sign-in codes");
    expect(titles).toContain("Staff member trying locked areas");
  });
  it("blocks and unblocks addresses, with expiry, audited", async () => {
    await expect(blockIp(db, "boss", "not an ip!", "x", 1, now)).rejects.toThrow(/internet address/);
    await blockIp(db, "boss", "203.0.113.5", "Password guessing", 1, now);
    expect(await isBlocked(db, "203.0.113.5", now)).toBe(true);
    expect(await isBlocked(db, "203.0.113.5", new Date(now.getTime() + 2 * 86_400_000))).toBe(false);
    await unblockIp(db, "boss", "203.0.113.5");
    expect(await isBlocked(db, "203.0.113.5", now)).toBe(false);
    expect((await db.select().from(auditLog).where(eq(auditLog.action, "security.ip_blocked"))).length).toBe(1);
  });
  it("pages events newest first and filters by type", async () => {
    const all = await listSecurityEvents(db, 1);
    expect(all.total).toBe(24);
    expect((await listSecurityEvents(db, 1, "code_failed")).total).toBe(5);
  });
});
