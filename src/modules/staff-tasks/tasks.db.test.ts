import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "@/db/client";
import { auditLog, staffPermissions, users } from "@/db/schema";
import { grantRole } from "@/modules/auth/roles";
import { resetAndMigrate } from "../../../tests/db-setup";
import { assignableStaff, createTask, listTasks, openTaskCount, reassignTask, setTaskStatus, tasksFor, TaskError } from "./tasks";

let db: Database;
let close: () => Promise<void>;
const admin = { id: "boss", roles: ["admin"] as const };
const sam = { id: "sam", roles: ["staff"] as const };
const ivy = { id: "ivy", roles: ["staff"] as const };

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  for (const [id, name] of [["boss", "Boss"], ["sam", "Sam Support"], ["ivy", "Ivy IT"], ["stu", "Stu Student"]]) {
    await db.insert(users).values({ id: id!, name: name!, email: `${id}@example.com`, emailVerified: true });
  }
  await grantRole(db, { userId: "boss", role: "admin", grantedBy: null, via: "test" });
  await grantRole(db, { userId: "sam", role: "staff", grantedBy: null, via: "test" });
  await grantRole(db, { userId: "ivy", role: "staff", grantedBy: null, via: "test" });
  await grantRole(db, { userId: "stu", role: "student", grantedBy: null, via: "test" });
  await db.insert(staffPermissions).values([{ userId: "sam", permission: "enquiries" }, { userId: "ivy", permission: "tech" }]);
});
afterAll(async () => close());

describe("staff tasks", () => {
  it("only offers people who can open the linked work", async () => {
    expect((await assignableStaff(db, "enquiry")).map((p) => p.id).sort()).toEqual(["boss", "sam"]);
    expect((await assignableStaff(db, "manual")).map((p) => p.id).sort()).toEqual(["boss", "ivy", "sam"]);
    expect((await assignableStaff(db, "host")).map((p) => p.id)).toEqual(["boss"]);
  });

  it("assigns, emails the assignee, refuses the wrong person, and audits", async () => {
    const notify = vi.fn(async () => undefined);
    const t = await createTask(db, admin, { kind: "enquiry", refId: "42", title: "Call Kim back", assigneeId: "sam", dueOn: "2026-12-20" }, notify);
    expect(notify).toHaveBeenCalledWith({ email: "sam@example.com", name: "Sam Support" }, { id: t.id, title: "Call Kim back", href: "/admin/enquiries/42" });
    await expect(createTask(db, admin, { kind: "enquiry", refId: "42", title: "Wrong person", assigneeId: "ivy" })).rejects.toThrow(TaskError);
    await expect(createTask(db, admin, { kind: "enquiry", title: "No link", assigneeId: "sam" })).rejects.toThrow(/isn't linked/);
    await expect(createTask(db, admin, { kind: "manual", title: "x", assigneeId: "sam" })).rejects.toThrow();
    expect(await openTaskCount(db, "sam")).toBe(1);
    expect((await tasksFor(db, "enquiry", "42"))[0]).toMatchObject({ title: "Call Kim back", assigneeName: "Sam Support", creatorName: "Boss" });
    const log = await db.select().from(auditLog).where(eq(auditLog.action, "task.created"));
    expect(log).toHaveLength(1);
  });

  it("lets the assignee finish or hand over, but not an unrelated staff member", async () => {
    const t = await createTask(db, sam, { kind: "manual", title: "Check the backup ran", assigneeId: "ivy" });
    await expect(setTaskStatus(db, { id: "other", roles: ["staff"] }, t.id, "done")).rejects.toThrow(/Only the person/);
    await setTaskStatus(db, ivy, t.id, "done");
    expect((await listTasks(db, { assigneeId: "ivy" }))).toHaveLength(0);
    expect((await listTasks(db, { assigneeId: "ivy", includeDone: true }))[0]).toMatchObject({ status: "done" });
    await setTaskStatus(db, sam, t.id, "open");
    await reassignTask(db, ivy, t.id, "boss");
    await expect(reassignTask(db, admin, t.id, "stu")).rejects.toThrow(/can't open/);
    expect(await openTaskCount(db, "boss")).toBe(1);
  });
});
