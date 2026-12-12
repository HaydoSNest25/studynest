// Live support chat (D-069). The "Message us" button lets signed-in students and hosts
// chat with the team in a support conversation, live. The team shows as online when a
// member with the Messages job has had the admin area open in the last few minutes;
// otherwise replies still arrive by email, as before.
import { and, desc, eq, gte, or, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { conversationReads, conversations, messages, staffPermissions, staffPresence, userRoles } from "@/db/schema";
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
export async function waitingChats(db: Database) {
  const [row] = await db.execute<{ n: number; latest: number | null }>(sql`
    select count(distinct c.id)::int as n, max(m.id)::int as latest
    from ${conversations} c join ${messages} m on m.conversation_id = c.id
    where c.kind = 'support' and c.status = 'open' and not m.from_staff and m.hidden_at is null
      and m.id > coalesce((select r.last_read_message_id from ${conversationReads} r
        where r.conversation_id = c.id and r.user_id is null), 0)`);
  return { count: Number(row?.n ?? 0), latestMessageId: row?.latest ?? null };
}


