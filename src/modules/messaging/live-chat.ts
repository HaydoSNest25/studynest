// Live support chat (D-069). The "Message us" button lets signed-in students and hosts
// chat with the team in a support conversation, live. The team shows as online when a
// member with the Messages job has had the admin area open in the last few minutes;
// otherwise replies still arrive by email, as before.
import { and, desc, eq, gte, ne, or, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { conversationPresence, conversationReads, conversations, messages, staffPermissions, staffPresence, userRoles, users, staffPhotos } from "@/db/schema";
import { MessagingError, openConversation, sendMessage, startSupportConversation, type Viewer } from "./messaging";

export const ONLINE_WINDOW_MS = 3 * 60_000;
export const LIVE_SUBJECT = "Live chat";

export async function markStaffSeen(db: Database, userId: string, now = new Date()) {
  await db.insert(staffPresence).values({ userId, seenAt: now }).onConflictDoUpdate({ target: staffPresence.userId, set: { seenAt: now } });
}

/** Is anyone who answers messages around right now? */
export async function teamOnline(db: Database, now = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - ONLINE_WINDOW_MS);
  const [row] = await db
    .select({ id: staffPresence.userId })
    .from(staffPresence)
    .where(
      and(
        gte(staffPresence.seenAt, since),
        or(
          sql`exists (select 1 from ${userRoles} r where r.user_id = ${staffPresence.userId} and r.role in ('admin', 'owner'))`,
          sql`exists (select 1 from ${staffPermissions} p where p.user_id = ${staffPresence.userId} and p.permission = 'messages')`,
        ),
      ),
    )
    .limit(1);
  return !!row;
}

/** The member's newest open support conversation, if any: the live chat carries on in it. */
export async function currentChat(db: Database, member: Viewer) {
  const [c] = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(
      and(
        eq(conversations.kind, "support"),
        eq(conversations.status, "open"),
        or(eq(conversations.hostId, member.id), eq(conversations.studentId, member.id)),
      ),
    )
    .orderBy(desc(conversations.lastMessageAt))
    .limit(1);
  return c ? openConversation(db, member, c.id) : null;
}

/** Sends a chat message: into the open support conversation, or a new one. */
export async function sendChat(db: Database, member: Viewer, body: string, now = new Date()) {
  if (!member.roles.includes("student") && !member.roles.includes("host")) {
    throw new MessagingError("Live chat is for student and host accounts. Use the contact form instead.");
  }
  const current = await currentChat(db, member);
  if (current) {
    const { conversation } = await sendMessage(db, member, current.conversation.id, body, now);
    return { conversationId: conversation.id, subject: conversation.subject, started: false };
  }
  const c = await startSupportConversation(db, member, { subject: LIVE_SUBJECT, body }, now);
  return { conversationId: c.id, subject: c.subject, started: true };
}

/** Support conversations with member messages the team hasn't read, for the staff alert. */
export async function waitingChats(db: Database, now = new Date()) {
  const [row] = await db.execute<{ n: number; latest: number | null; oldest: string | null }>(sql`
    select count(distinct c.id)::int as n, max(m.id)::int as latest, min(m.created_at) as oldest
    from ${conversations} c join ${messages} m on m.conversation_id = c.id
    where c.kind = 'support' and c.status = 'open' and not m.from_staff and m.hidden_at is null
      and m.id > coalesce((select r.last_read_message_id from ${conversationReads} r
        where r.conversation_id = c.id and r.user_id is null), 0)`);
  // How long the longest-waiting member has had no reply, in whole minutes (D-073).
  const waitedMinutes = row?.oldest ? Math.max(0, Math.floor((now.getTime() - new Date(row.oldest).getTime()) / 60_000)) : 0;
  return { count: Number(row?.n ?? 0), latestMessageId: row?.latest ?? null, waitedMinutes };
}

// ---- Typing dots, who's answering, and leaving the chat (D-073) ----

/** Typing dots show while the other side typed in the last few seconds. */
export const TYPING_WINDOW_MS = 6_000;
/** A team member who hasn't had the chat open for this long has left it. */
export const LEFT_AFTER_MS = 2 * 60_000;

export async function touchPresence(db: Database, conversationId: number, userId: string, typing: boolean, now = new Date()) {
  await db
    .insert(conversationPresence)
    .values({ conversationId, userId, seenAt: now, typingAt: typing ? now : null })
    .onConflictDoUpdate({
      target: [conversationPresence.conversationId, conversationPresence.userId],
      set: typing ? { seenAt: now, typingAt: now } : { seenAt: now },
    });
}

/**
 * What one side of a conversation should see about the other: typing dots, and for a
 * member in a support chat, the first name of the team member answering and whether
 * they've left. Staff never see each other as "typing" in a member's place.
 */
export async function chatPresence(
  db: Database,
  c: { id: number; kind: string; hostId: string | null; studentId: string | null },
  viewer: { id: string; staffView: boolean },
  now = new Date(),
) {
  const members = [c.hostId, c.studentId].filter((x): x is string => !!x);
  const rows = await db.select().from(conversationPresence).where(and(eq(conversationPresence.conversationId, c.id), ne(conversationPresence.userId, viewer.id)));
  const others = rows.filter((r) => (viewer.staffView ? members.includes(r.userId) : !members.includes(r.userId) || c.kind !== "support"));
  const typing = others.some((r) => r.typingAt && now.getTime() - r.typingAt.getTime() < TYPING_WINDOW_MS);
  const none = { typing, agent: null, agentId: null, agentPhoto: null, agentLeft: false };
  if (viewer.staffView || c.kind !== "support") return none;
  const [last] = await db
    .select({ senderId: messages.senderId, name: users.name })
    .from(messages)
    .innerJoin(users, eq(users.id, messages.senderId))
    .where(and(eq(messages.conversationId, c.id), eq(messages.fromStaff, true)))
    .orderBy(desc(messages.id))
    .limit(1);
  if (!last?.senderId) return none;
  const seen = rows.find((r) => r.userId === last.senderId);
  const agentLeft = !seen || now.getTime() - seen.seenAt.getTime() > LEFT_AFTER_MS;
  // D-078: the team member's photo, when they've added one.
  const [photo] = await db.select({ key: staffPhotos.photoKey }).from(staffPhotos).where(eq(staffPhotos.userId, last.senderId));
  const agentPhoto = photo ? `/api/staff-photos/${encodeURIComponent(last.senderId)}?v=${encodeURIComponent(photo.key.slice(-12))}` : null;
  return { typing, agent: last.name.trim().split(/\s+/)[0] ?? null, agentId: last.senderId, agentPhoto, agentLeft };
}

/** The member ends the live chat: it closes, and they can rate it. */
export async function endChat(db: Database, member: Viewer, conversationId: number) {
  const [c] = await db
    .update(conversations)
    .set({ status: "closed" })
    .where(and(eq(conversations.id, conversationId), eq(conversations.kind, "support"), or(eq(conversations.hostId, member.id), eq(conversations.studentId, member.id))))
    .returning();
  if (!c) throw new MessagingError("That chat isn't there.");
  return c;
}

export async function rateChat(db: Database, member: Viewer, conversationId: number, rating: "good" | "bad") {
  const [c] = await db
    .update(conversations)
    .set({ rating })
    .where(and(eq(conversations.id, conversationId), eq(conversations.kind, "support"), or(eq(conversations.hostId, member.id), eq(conversations.studentId, member.id))))
    .returning({ id: conversations.id });
  if (!c) throw new MessagingError("That chat isn't there.");
}

/** Removes presence older than a day (called by the daily job). */
export async function prunePresence(db: Database, now = new Date()) {
  const cutoff = new Date(now.getTime() - 86_400_000);
  await db.delete(conversationPresence).where(sql`${conversationPresence.seenAt} < ${cutoff.toISOString()}`);
}
