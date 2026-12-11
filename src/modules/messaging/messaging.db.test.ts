import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { conversations, messages, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { MASK } from "./contact-details";
import {
  listMemberConversations,
  messagesSince,
  listOpenReports,
  listSupportConversations,
  MAX_MESSAGES_PER_HOUR,
  MessagingError,
  openConversation,
  reportMessage,
  resolveReport,
  sendMessage,
  setConversationStatus,
  startSupportConversation,
  supportRecipient,
  unreadCount,
} from "./messaging";

let db: Database;
let close: () => Promise<void>;
const host = { id: "host1", roles: ["host"] as const };
const other = { id: "host2", roles: ["host"] as const };
const staff = { id: "staff1", roles: ["staff"] as const };
const student = { id: "stu1", roles: ["student"] as const };

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  for (const id of ["host1", "host2", "staff1", "stu1", "spammer"]) {
    await db.insert(users).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
  }
});
afterAll(async () => close());

describe("support conversations", () => {
  let id: number;

  it("a host writes to the team; only they and staff can see it", async () => {
    const c = await startSupportConversation(db, host, { subject: "Question about photos", body: "Can I add more than 12?" });
    id = c.id;
    expect(c).toMatchObject({ kind: "support", hostId: "host1", studentId: null, status: "open" });
    expect(await openConversation(db, other, id)).toBeNull();
    expect(await openConversation(db, student, id)).toBeNull();
    const seen = await openConversation(db, staff, id);
    expect(seen?.staffView).toBe(true);
    expect(seen?.messages.map((m) => m.body)).toEqual(["Can I add more than 12?"]);
  });

  it("tracks unread messages for the host and the team separately", async () => {
    expect(await unreadCount(db, "host1")).toBe(0);
    expect(await supportRecipient(db, id)).toEqual({
      email: "host1@example.com",
      name: "host1",
      subject: "Question about photos",
      path: `/host/messages/${id}`,
    });
    const team = await listSupportConversations(db, "open");
    expect(team.find((c) => c.id === id)?.unread).toBe(0); // staff just opened it
    await sendMessage(db, staff, id, "Not yet, but it's on our list. My number is 0412 345 678.");
    expect(await unreadCount(db, "host1")).toBe(1);
    const opened = await openConversation(db, host, id);
    // Contact details are fine in support threads, and staff replies are marked as from the team.
    expect(opened?.messages.at(-1)).toMatchObject({ fromStaff: true, masked: false, body: expect.stringContaining("0412") });
    expect(await unreadCount(db, "host1")).toBe(0);
    await sendMessage(db, host, id, "Thanks!");
    expect((await listSupportConversations(db, "unread")).map((c) => c.id)).toContain(id);
  });

  it("closed conversations take no more messages from members", async () => {
    await setConversationStatus(db, staff, id, "closed");
    await expect(sendMessage(db, host, id, "One more thing")).rejects.toThrow(/closed/);
    await expect(setConversationStatus(db, host, id, "open")).rejects.toThrow(MessagingError);
    expect((await listSupportConversations(db, "closed")).map((c) => c.id)).toContain(id);
  });
});

describe("enquiries", () => {
  it("mask contact details before a booking", async () => {
    const [c] = await db
      .insert(conversations)
      .values({ kind: "enquiry", hostId: "host1", studentId: "stu1", subject: "Room near CSU" })
      .returning();
    const { message } = await sendMessage(db, student, c!.id, "Hi! Text me on 0412 345 678 or jo@example.com");
    expect(message.masked).toBe(true);
    expect(message.body).toBe(`Hi! Text me on ${MASK} or ${MASK}`);
    // Staff can't wander into private enquiries; they see them only through reports.
    expect(await openConversation(db, staff, c!.id)).toBeNull();
    expect((await listMemberConversations(db, "stu1")).map((r) => r.id)).toContain(c!.id);
  });
});

describe("safety", () => {
  it("lets a recipient report a message and staff hide it", async () => {
    const c = await startSupportConversation(db, other, { subject: "Help", body: "Hello" });
    const { message } = await sendMessage(db, staff, c.id, "Something rude");
    await expect(reportMessage(db, staff, message.id, "my own")).rejects.toThrow(/own message/);
    await expect(reportMessage(db, host, message.id, "not mine to see")).rejects.toThrow(/not found/);
    await reportMessage(db, other, message.id, "This was rude");
    await expect(reportMessage(db, other, message.id, "again")).rejects.toThrow(/already reported/);
    const reports = await listOpenReports(db);
    expect(reports).toHaveLength(1);
    await resolveReport(db, staff, reports[0]!.id, true);
    expect(await listOpenReports(db)).toHaveLength(0);
    const hostView = await openConversation(db, other, c.id);
    expect(hostView?.messages.map((m) => m.body)).toEqual(["Hello"]);
    const staffView = await openConversation(db, staff, c.id);
    expect(staffView?.messages.at(-1)?.hiddenAt).not.toBeNull();
  });

  it("limits how many messages someone can send in an hour", async () => {
    const spammer = { id: "spammer", roles: ["host"] as const };
    const c = await startSupportConversation(db, spammer, { subject: "Spam", body: "1" });
    const now = new Date();
    await db.insert(messages).values(
      Array.from({ length: MAX_MESSAGES_PER_HOUR - 1 }, (_, i) => ({ conversationId: c.id, senderId: "spammer", body: `m${i}`, createdAt: now })),
    );
    await expect(sendMessage(db, spammer, c.id, "one too many")).rejects.toThrow(/lot of messages/);
    const count = await db.select().from(messages).where(eq(messages.conversationId, c.id));
    expect(count).toHaveLength(MAX_MESSAGES_PER_HOUR);
  });
});

describe("live chat updates", () => {
  it("returns only new messages, marks them read, and reports how far the other side has read", async () => {
    const c = await startSupportConversation(db, host, { subject: "Live chat", body: "Hello team" });
    const first = await openConversation(db, host, c.id);
    expect(first?.theirRead).toBe(0); // the team hasn't opened it
    const lastId = first!.messages.at(-1)!.id;
    expect(await messagesSince(db, other, c.id, 0)).toBeNull();
    // Staff open it (team has now read it) and reply.
    await openConversation(db, staff, c.id);
    const reply = await sendMessage(db, staff, c.id, "Hi! How can we help?");
    const update = await messagesSince(db, host, c.id, lastId);
    expect(update?.messages.map((m) => m.body)).toEqual(["Hi! How can we help?"]);
    expect(update?.theirRead).toBeGreaterThanOrEqual(lastId);
    expect((await messagesSince(db, host, c.id, reply.message.id))?.messages).toEqual([]);
    // Read live, so not unread, and the inbox shows a preview.
    const row = (await listMemberConversations(db, "host1")).find((r) => r.id === c.id)!;
    expect(row).toMatchObject({ unread: 0, preview: "Hi! How can we help?", lastFromMe: false });
  });
});

