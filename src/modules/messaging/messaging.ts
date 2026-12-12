// Messaging (milestone 13). Hosts (and students, from Phase 3) talk to the
// StudyNest team in "support" conversations; students will ask hosts about a
// listing in "enquiry" conversations, where contact details are masked until a
// booking. Every read and write checks who's asking.
import { enforce } from "@/modules/security/limits";
import { and, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { auditLog, bookings, conversationReads, conversations, listings, messageReports, messages, users } from "@/db/schema";
import { isListingLive } from "@/modules/search/search";
import type { Role } from "@/modules/auth/roles";
import { screenMessage } from "./contact-details";

export class MessagingError extends Error {}

export const RENT_BIDDING_REFUSAL =
  "Offering or asking for more than the listed rent (rent bidding) isn't allowed on StudyNest. The rent is the price shown on the listing. Please reword your message.";

/** Has this student's stay in this room started (signed, first rent paid, start date reached)? Then messages go through as written. */
async function stayStarted(db: Database, listingId: number | null, studentId: string | null, now: Date) {
  if (!listingId || !studentId) return false;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(now);
  const rows = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.listingId, listingId), eq(bookings.studentId, studentId), inArray(bookings.status, ["confirmed", "completed"]), sql`${bookings.startsOn} <= ${today}`))
    .limit(1);
  return rows.length > 0;
}

/** Screens a host-student message: masks contact details and swearing before the stay starts, and refuses rent bidding. */
async function screenForEnquiry(db: Database, c: { listingId: number | null; studentId: string | null }, text: string, now: Date) {
  const screened = screenMessage(text);
  if (screened.rentBidding) throw new MessagingError(RENT_BIDDING_REFUSAL);
  if (await stayStarted(db, c.listingId, c.studentId, now)) return { text, masked: false };
  return { text: screened.text, masked: screened.masked };
}

/** Who is asking. Staff powers only count with an authenticator app (callers pass effective roles). */
export type Viewer = { id: string; roles: readonly Role[] };
const isStaff = (v: Viewer) => v.roles.includes("staff") || v.roles.includes("admin");

export const MAX_MESSAGES_PER_HOUR = 30;

const body = z.string().trim().min(1, "Write a message first.").max(4000, "Please keep messages under 4,000 characters.");
export const newConversationSchema = z.object({
  subject: z.string().trim().min(3, "Add a short subject.").max(120, "Please keep the subject under 120 characters."),
  body,
});
export const replySchema = z.object({ body });
export const reportSchema = z.object({
  reason: z.string().trim().min(5, "Tell us briefly what's wrong.").max(1000, "Please keep this under 1,000 characters."),
});

type Conversation = typeof conversations.$inferSelect;

function canSee(c: Conversation, v: Viewer) {
  return c.hostId === v.id || c.studentId === v.id || (c.kind === "support" && isStaff(v));
}

async function assertNotFlooding(db: Database, senderId: string, now: Date) {
  const since = new Date(now.getTime() - 60 * 60 * 1000);
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(messages)
    .where(and(eq(messages.senderId, senderId), gt(messages.createdAt, since)));
  if ((row?.n ?? 0) >= MAX_MESSAGES_PER_HOUR) {
    throw new MessagingError("You've sent a lot of messages in the last hour. Please wait a little and try again.");
  }
}

/** A member starts a conversation with the StudyNest team. */
export async function startSupportConversation(
  db: Database,
  member: Viewer,
  input: z.infer<typeof newConversationSchema>,
  now = new Date(),
) {
  if (isStaff(member) && !member.roles.includes("host") && !member.roles.includes("student")) {
    throw new MessagingError("Team members reply to conversations from the admin inbox.");
  }
  await assertNotFlooding(db, member.id, now);
  const asHost = member.roles.includes("host");
  return db.transaction(async (tx) => {
    const [c] = await tx
      .insert(conversations)
      .values({
        kind: "support",
        hostId: asHost ? member.id : null,
        studentId: asHost ? null : member.id,
        subject: input.subject,
        lastMessageAt: now,
        createdAt: now,
      })
      .returning();
    const [m] = await tx
      .insert(messages)
      .values({ conversationId: c!.id, senderId: member.id, body: input.body, createdAt: now })
      .returning({ id: messages.id });
    await markRead(tx, c!.id, member.id, m!.id);
    return c!;
  });
}

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

async function markRead(db: Database | Tx, conversationId: number, userId: string | null, messageId: number) {
  // Raw SQL because the unique key is an expression (null user = the whole team).
  await db.execute(sql`
    insert into ${conversationReads} (conversation_id, user_id, last_read_message_id)
    values (${conversationId}, ${userId}, ${messageId})
    on conflict (conversation_id, coalesce(user_id, ''))
    do update set last_read_message_id = greatest(${conversationReads}.last_read_message_id, excluded.last_read_message_id)`);
}

/**
 * Adds a reply. Staff reply as the StudyNest team on support conversations.
 * Contact details are masked in enquiries (always, until bookings exist).
 */
export async function sendMessage(db: Database, sender: Viewer, conversationId: number, text: string, now = new Date()) {
  const [c] = await db.select().from(conversations).where(eq(conversations.id, conversationId));
  if (!c || !canSee(c, sender)) throw new MessagingError("Conversation not found.");
  if (c.status === "closed" && !isStaff(sender)) throw new MessagingError("This conversation is closed. Start a new one if you need help.");
  await assertNotFlooding(db, sender.id, now);
  const fromStaff = c.kind === "support" && c.hostId !== sender.id && c.studentId !== sender.id;
  const { text: stored, masked } = c.kind === "enquiry" ? await screenForEnquiry(db, c, text, now) : { text, masked: false };
  return db.transaction(async (tx) => {
    const [m] = await tx
      .insert(messages)
      .values({ conversationId, senderId: sender.id, fromStaff, body: stored, masked, createdAt: now })
      .returning();
    await tx
      .update(conversations)
      .set({ lastMessageAt: now, ...(fromStaff ? {} : { status: "open" as const }) })
      .where(eq(conversations.id, conversationId));
    await markRead(tx, conversationId, fromStaff ? null : sender.id, m!.id);
    return { message: m!, conversation: c, fromStaff };
  });
}

const messageView = {
  id: messages.id,
  body: messages.body,
  masked: messages.masked,
  fromStaff: messages.fromStaff,
  senderId: messages.senderId,
  senderName: users.name,
  hiddenAt: messages.hiddenAt,
  createdAt: messages.createdAt,
};

async function loadMessages(db: Database, c: Conversation, staffView: boolean, afterId = 0) {
  const rows = await db
    .select(messageView)
    .from(messages)
    .leftJoin(users, eq(users.id, messages.senderId))
    .where(and(eq(messages.conversationId, c.id), gt(messages.id, afterId)))
    .orderBy(messages.id);
  return staffView ? rows : rows.filter((m) => !m.hiddenAt);
}

/**
 * How far the other side has read, for "Seen" under your own messages. A member sees
 * the team's position on support threads and the other member's on enquiries; staff
 * see the member's.
 */
async function otherSideRead(db: Database, c: Conversation, viewer: Viewer, staffView: boolean): Promise<number> {
  const other: string | null | undefined = staffView
    ? (c.hostId ?? c.studentId)
    : c.kind === "support"
      ? null
      : c.hostId === viewer.id
        ? c.studentId
        : c.hostId;
  if (other === undefined) return 0;
  const [row] = await db
    .select({ id: conversationReads.lastReadMessageId })
    .from(conversationReads)
    .where(and(eq(conversationReads.conversationId, c.id), other === null ? isNull(conversationReads.userId) : eq(conversationReads.userId, other)));
  return row?.id ?? 0;
}

/** The conversation and its messages, marking them read for the viewer. Hidden messages show only to staff. */
export async function openConversation(db: Database, viewer: Viewer, conversationId: number) {
  const [c] = await db.select().from(conversations).where(eq(conversations.id, conversationId));
  if (!c || !canSee(c, viewer)) return null;
  const staffView = isStaff(viewer) && c.hostId !== viewer.id && c.studentId !== viewer.id;
  // Where the viewer had read up to before opening, for the "New" divider.
  const [before] = await db
    .select({ id: conversationReads.lastReadMessageId })
    .from(conversationReads)
    .where(and(eq(conversationReads.conversationId, c.id), staffView ? isNull(conversationReads.userId) : eq(conversationReads.userId, viewer.id)));
  const visible = await loadMessages(db, c, staffView);
  const last = visible.at(-1);
  if (last) await markRead(db, conversationId, staffView ? null : viewer.id, last.id);
  const people = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.id, [c.hostId, c.studentId].filter((x): x is string => !!x)));
  return { conversation: c, messages: visible, staffView, people, readBefore: before?.id ?? 0, theirRead: await otherSideRead(db, c, viewer, staffView) };
}

/** Whether this person may see a conversation (for the typing dots, D-073). */
export async function canViewConversation(db: Database, viewer: Viewer, conversationId: number) {
  const [c] = await db.select().from(conversations).where(eq(conversations.id, conversationId));
  return !!c && canSee(c, viewer);
}

/** New messages since `afterId`, for live updates while a conversation is open. Marks them read. */
export async function messagesSince(db: Database, viewer: Viewer, conversationId: number, afterId: number) {
  const [c] = await db.select().from(conversations).where(eq(conversations.id, conversationId));
  if (!c || !canSee(c, viewer)) return null;
  const staffView = isStaff(viewer) && c.hostId !== viewer.id && c.studentId !== viewer.id;
  const fresh = await loadMessages(db, c, staffView, afterId);
  const last = fresh.at(-1);
  if (last) await markRead(db, conversationId, staffView ? null : viewer.id, last.id);
  return { messages: fresh, status: c.status, theirRead: await otherSideRead(db, c, viewer, staffView), conversation: c, staffView };
}

/** A member's conversations, newest first, with unread counts. */
export async function listMemberConversations(db: Database, userId: string) {
  const unread = sql<number>`(select count(*)::int from ${messages} m
    where m.conversation_id = "conversations"."id" and m.hidden_at is null
    and (m.sender_id is distinct from ${userId})
    and m.id > coalesce((select r.last_read_message_id from ${conversationReads} r
      where r.conversation_id = "conversations"."id" and r.user_id = ${userId}), 0))`;
  return db
    .select({
      id: conversations.id,
      kind: conversations.kind,
      subject: conversations.subject,
      status: conversations.status,
      lastMessageAt: conversations.lastMessageAt,
      unread,
      // The latest visible message, shortened, for the inbox preview.
      preview: sql<string | null>`(select left(m.body, 140) from ${messages} m
        where m.conversation_id = "conversations"."id" and m.hidden_at is null order by m.id desc limit 1)`,
      lastFromMe: sql<boolean>`coalesce((select m.sender_id = ${userId} from ${messages} m
        where m.conversation_id = "conversations"."id" and m.hidden_at is null order by m.id desc limit 1), false)`,
    })
    .from(conversations)
    .where(or(eq(conversations.hostId, userId), eq(conversations.studentId, userId)))
    .orderBy(desc(conversations.lastMessageAt))
    .limit(100);
}

export async function unreadCount(db: Database, userId: string) {
  const rows = await listMemberConversations(db, userId);
  return rows.reduce((n, r) => n + r.unread, 0);
}

/** Support conversations for the team inbox, with unread counts for the team. */
export async function listSupportConversations(db: Database, filter: "open" | "closed" | "unread" = "open") {
  const unread = sql<number>`(select count(*)::int from ${messages} m
    where m.conversation_id = "conversations"."id" and not m.from_staff
    and m.id > coalesce((select r.last_read_message_id from ${conversationReads} r
      where r.conversation_id = "conversations"."id" and r.user_id is null), 0))`;
  const rows = await db
    .select({
      id: conversations.id,
      subject: conversations.subject,
      status: conversations.status,
      lastMessageAt: conversations.lastMessageAt,
      memberName: users.name,
      unread,
    })
    .from(conversations)
    .leftJoin(users, sql`${users.id} = coalesce(${conversations.hostId}, ${conversations.studentId})`)
    .where(and(eq(conversations.kind, "support"), filter === "closed" ? eq(conversations.status, "closed") : eq(conversations.status, "open")))
    .orderBy(desc(conversations.lastMessageAt))
    .limit(200);
  return filter === "unread" ? rows.filter((r) => r.unread > 0) : rows;
}

export async function setConversationStatus(db: Database, staff: Viewer, conversationId: number, status: "open" | "closed") {
  if (!isStaff(staff)) throw new MessagingError("Only the team can do that.");
  await db.transaction(async (tx) => {
    const [c] = await tx.update(conversations).set({ status }).where(eq(conversations.id, conversationId)).returning({ id: conversations.id });
    if (!c) throw new MessagingError("Conversation not found.");
    await tx.insert(auditLog).values({
      actorUserId: staff.id,
      action: `conversation.${status === "closed" ? "closed" : "reopened"}`,
      entityType: "conversation",
      entityId: String(conversationId),
    });
  });
}

// ---- Safety ----

export async function reportMessage(db: Database, reporter: Viewer, messageId: number, reason: string) {
  const [row] = await db
    .select({ m: messages, c: conversations })
    .from(messages)
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .where(eq(messages.id, messageId));
  if (!row || !canSee(row.c, reporter) || row.m.hiddenAt) throw new MessagingError("Message not found.");
  if (row.m.senderId === reporter.id) throw new MessagingError("You can't report your own message.");
  await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(messageReports)
      .values({ messageId, reporterId: reporter.id, reason })
      .onConflictDoNothing()
      .returning({ id: messageReports.id });
    if (!inserted.length) throw new MessagingError("You've already reported this message. Our team will look at it.");
    await tx.insert(auditLog).values({
      actorUserId: reporter.id,
      action: "message.reported",
      entityType: "message",
      entityId: String(messageId),
    });
  });
}

export async function listOpenReports(db: Database) {
  return db
    .select({
      id: messageReports.id,
      reason: messageReports.reason,
      createdAt: messageReports.createdAt,
      messageId: messages.id,
      body: messages.body,
      hiddenAt: messages.hiddenAt,
      conversationId: messages.conversationId,
      kind: conversations.kind,
      reporterName: sql<string | null>`(select name from ${users} where id = ${messageReports.reporterId})`,
      senderName: sql<string | null>`(select name from ${users} where id = ${messages.senderId})`,
    })
    .from(messageReports)
    .innerJoin(messages, eq(messages.id, messageReports.messageId))
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .where(eq(messageReports.status, "open"))
    .orderBy(messageReports.createdAt)
    .limit(200);
}

/** Staff decide on a report: hide the message (it stays on record) or leave it. Either way the report closes. */
export async function resolveReport(db: Database, staff: Viewer, reportId: number, hide: boolean, now = new Date()) {
  if (!isStaff(staff)) throw new MessagingError("Only the team can do that.");
  await db.transaction(async (tx) => {
    const [r] = await tx
      .update(messageReports)
      .set({ status: "resolved", resolvedBy: staff.id, resolvedAt: now })
      .where(and(eq(messageReports.id, reportId), eq(messageReports.status, "open")))
      .returning({ messageId: messageReports.messageId });
    if (!r) throw new MessagingError("That report has already been dealt with.");
    if (hide) {
      await tx
        .update(messages)
        .set({ hiddenAt: now, hiddenBy: staff.id })
        .where(and(eq(messages.id, r.messageId), isNull(messages.hiddenAt)));
      // Other open reports about the same message are settled by the same decision.
      await tx
        .update(messageReports)
        .set({ status: "resolved", resolvedBy: staff.id, resolvedAt: now })
        .where(and(eq(messageReports.messageId, r.messageId), eq(messageReports.status, "open")));
    }
    await tx.insert(auditLog).values({
      actorUserId: staff.id,
      action: hide ? "message.hidden" : "message.report_dismissed",
      entityType: "message",
      entityId: String(r.messageId),
    });
  });
}

export async function messagingCounts(db: Database) {
  const [row] = await db
    .select({
      openReports: sql<number>`(select count(*)::int from ${messageReports} where status = 'open')`,
    })
    .from(sql`(select 1) as one`);
  const unread = (await listSupportConversations(db, "unread")).length;
  return { openReports: row!.openReports, unreadSupport: unread };
}

/** Who to email when the team replies: the member in a support conversation. */
export async function supportRecipient(db: Database, conversationId: number) {
  const [row] = await db
    .select({ email: users.email, name: users.name, hostId: conversations.hostId, subject: conversations.subject })
    .from(conversations)
    .innerJoin(users, sql`${users.id} = coalesce(${conversations.hostId}, ${conversations.studentId})`)
    .where(and(eq(conversations.id, conversationId), eq(conversations.kind, "support")));
  if (!row) return null;
  return { email: row.email, name: row.name, subject: row.subject, path: row.hostId ? `/host/messages/${conversationId}` : "/account" };
}

// ---- Student enquiries about a room (milestone 19) ----

export const enquirySchema = z.object({ body });

/**
 * A student asks the host about a live room. Reuses their open conversation about
 * the same room if there is one. Contact details are masked, as in every enquiry.
 */
export async function startEnquiry(db: Database, student: Viewer, listingId: number, text: string, now = new Date()) {
  await enforce(db, "enquiry", student.id, (m) => new MessagingError(m), now);
  if (!student.roles.includes("student")) throw new MessagingError("Only students can ask hosts about a room.");
  const [l] = await db.select({ id: listings.id, hostId: listings.hostId, title: listings.title }).from(listings).where(eq(listings.id, listingId));
  if (!l || !(await isListingLive(db, listingId))) throw new MessagingError("That room isn't available any more.");
  if (l.hostId === student.id) throw new MessagingError("That's your own room.");
  const [existing] = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(and(eq(conversations.kind, "enquiry"), eq(conversations.studentId, student.id), eq(conversations.listingId, listingId), eq(conversations.status, "open")))
    .limit(1);
  if (existing) {
    const sent = await sendMessage(db, student, existing.id, text, now);
    return { conversationId: existing.id, hostId: l.hostId, subject: sent.conversation.subject };
  }
  await assertNotFlooding(db, student.id, now);
  const subject = `Question about: ${(l.title ?? "a room").slice(0, 100)}`;
  const { text: stored, masked } = await screenForEnquiry(db, { listingId, studentId: student.id }, text, now);
  const id = await db.transaction(async (tx) => {
    const [c] = await tx
      .insert(conversations)
      .values({ kind: "enquiry", hostId: l.hostId, studentId: student.id, listingId, subject, lastMessageAt: now, createdAt: now })
      .returning({ id: conversations.id });
    const [m] = await tx.insert(messages).values({ conversationId: c!.id, senderId: student.id, body: stored, masked, createdAt: now }).returning({ id: messages.id });
    await markRead(tx, c!.id, student.id, m!.id);
    await tx.insert(auditLog).values({ actorUserId: student.id, action: "enquiry.started", entityType: "listing", entityId: String(listingId) });
    return c!.id;
  });
  return { conversationId: id, hostId: l.hostId, subject };
}

/** The other member in a conversation (for email alerts). Never the team. */
export async function otherParty(db: Database, conversationId: number, senderId: string) {
  const [c] = await db.select({ hostId: conversations.hostId, studentId: conversations.studentId, kind: conversations.kind }).from(conversations).where(eq(conversations.id, conversationId));
  if (!c || c.kind !== "enquiry") return null;
  const otherId = c.hostId === senderId ? c.studentId : c.hostId;
  if (!otherId) return null;
  const [u] = await db.select({ email: users.email, name: users.name }).from(users).where(eq(users.id, otherId));
  return u ? { ...u, isHost: otherId === c.hostId } : null;
}
