import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { staffPermissions, userRoles, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { currentChat, markStaffSeen, ONLINE_WINDOW_MS, sendChat, teamOnline, waitingChats } from "./live-chat";
import { openConversation, sendMessage } from "./messaging";

let db: Database;
let close: () => Promise<void>;
const student = { id: "stu", roles: ["student"] as const };
const staff = { id: "staff", roles: ["staff"] as const };

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  for (const id of ["stu", "staff", "helper"]) await db.insert(users).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
  await db.insert(userRoles).values([{ userId: "staff", role: "staff" }, { userId: "helper", role: "staff" }]);
  await db.insert(staffPermissions).values({ userId: "staff", permission: "messages" });
});
afterAll(async () => close());

describe("live support chat (D-069)", () => {
  it("shows the team online only while someone who answers messages is around", async () => {
    const now = new Date();
    expect(await teamOnline(db, now)).toBe(false);
    await markStaffSeen(db, "helper", now); // staff, but not on Messages
    expect(await teamOnline(db, now)).toBe(false);
    await markStaffSeen(db, "staff", now);
    expect(await teamOnline(db, now)).toBe(true);
    expect(await teamOnline(db, new Date(now.getTime() + ONLINE_WINDOW_MS + 1000))).toBe(false);
  });

  it("starts one support chat and carries on in it", async () => {
    expect(await currentChat(db, student)).toBeNull();
    const first = await sendChat(db, student, "Hi, is the Turvey Park room near the bus?");
    expect(first.started).toBe(true);
    expect((await waitingChats(db)).count).toBe(1);
    const second = await sendChat(db, student, "Also, are bills included?");
    expect(second).toMatchObject({ started: false, conversationId: first.conversationId });
    await openConversation(db, staff, first.conversationId); // the team reads it
    expect((await waitingChats(db)).count).toBe(0);
    await sendMessage(db, staff, first.conversationId, "Hi! Yes, two stops away.");
    const chat = await currentChat(db, student);
    expect(chat!.messages.map((m) => m.body)).toEqual(["Hi, is the Turvey Park room near the bus?", "Also, are bills included?", "Hi! Yes, two stops away."]);
  });

  it("is only for student and host accounts", async () => {
    await expect(sendChat(db, { id: "staff", roles: [] }, "hello there")).rejects.toThrow(/student and host/);
  });
});
