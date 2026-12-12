import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { staffPermissions, userRoles, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { chatPresence, currentChat, endChat, LEFT_AFTER_MS, markStaffSeen, ONLINE_WINDOW_MS, rateChat, sendChat, teamOnline, touchPresence, waitingChats } from "./live-chat";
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

describe("live chat extras (D-073)", () => {
  it("shows typing dots, who is answering, when they've left, and how long a member has waited", async () => {
    const now = new Date();
    const { conversationId } = await sendChat(db, student, "Are pets allowed in the Kooringal room?", now);
    expect((await waitingChats(db, new Date(now.getTime() + 5 * 60_000))).waitedMinutes).toBeGreaterThanOrEqual(4);
    const c = { id: conversationId, kind: "support", hostId: null, studentId: "stu" };
    await touchPresence(db, conversationId, "staff", true, now);
    expect((await chatPresence(db, c, { id: "stu", staffView: false }, now)).typing).toBe(true);
    await sendMessage(db, staff, conversationId, "Let me check with the host.");
    expect(await chatPresence(db, c, { id: "stu", staffView: false }, new Date(now.getTime() + 10_000))).toEqual({ typing: false, agent: "staff", agentId: "staff", agentPhoto: null, agentLeft: false });
    expect((await chatPresence(db, c, { id: "stu", staffView: false }, new Date(now.getTime() + LEFT_AFTER_MS + 1000))).agentLeft).toBe(true);
    await touchPresence(db, conversationId, "stu", true, now);
    expect((await chatPresence(db, c, { id: "staff", staffView: true }, now)).typing).toBe(true);
    await endChat(db, student, conversationId);
    await rateChat(db, student, conversationId, "good");
    await expect(rateChat(db, { id: "helper", roles: ["student"] }, conversationId, "bad")).rejects.toThrow(/isn't there/);
    expect(await currentChat(db, student)).toBeNull();
  });
});
