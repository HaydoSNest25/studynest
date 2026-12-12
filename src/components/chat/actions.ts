"use server";
// Sends a live chat message from the "Message us" button (D-069).
import { getDb } from "@/db";
import { siteConfig } from "@/lib/site";
import { requireUser } from "@/modules/auth/server";
import { emailSender, teamNotifier } from "@/modules/email/server";
import { escapeHtml } from "@/modules/email/templates";
import { teamMessageEmail } from "@/modules/email/templates";
import { endChat, rateChat, sendChat, teamOnline } from "@/modules/messaging/live-chat";
import { MessagingError, openConversation, replySchema } from "@/modules/messaging/messaging";

export type ChatSendState = { ok: boolean; error?: string; conversationId?: number; attempt: number } | null;

export async function sendChatMessage(previous: ChatSendState, form: FormData): Promise<ChatSendState> {
  const me = await requireUser();
  const attempt = (previous?.attempt ?? 0) + 1;
  const parsed = replySchema.safeParse({ body: String(form.get("body") ?? "") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message, attempt };
  const db = getDb();
  const member = { id: me.id, roles: me.roles.filter((r) => r === "student" || r === "host") };
  try {
    const sent = await sendChat(db, member, parsed.data.body);
    // Email the team inbox when a chat starts, or when nobody is in the admin area to see it.
    if (sent.started || !(await teamOnline(db))) {
      const team = teamNotifier("Chat alert not sent");
      if (team) {
        const url = new URL(`/admin/messages/${sent.conversationId}`, siteConfig().url).toString();
        await team.send(teamMessageEmail(team.to, me.name, sent.subject, url)).catch((error: unknown) => {
          console.error("Chat alert not sent:", error instanceof Error ? error.message : "send failed");
        });
      }
    }
    return { ok: true, conversationId: sent.conversationId, attempt };
  } catch (error) {
    if (error instanceof MessagingError) return { ok: false, error: error.message, attempt };
    throw error;
  }
}

const memberOf = (roles: readonly string[]) => roles.filter((r): r is "student" | "host" => r === "student" || r === "host");
const when = (d: Date) => new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(d);

/** Ends the live chat (D-073) and emails the member a copy. */
export async function endChatAction(conversationId: number): Promise<{ ok: boolean; emailed: boolean }> {
  const me = await requireUser();
  const db = getDb();
  const member = { id: me.id, roles: memberOf(me.roles) };
  const id = Number(conversationId);
  if (!Number.isSafeInteger(id)) return { ok: false, emailed: false };
  try {
    await endChat(db, member, id);
  } catch (error) {
    if (error instanceof MessagingError) return { ok: false, emailed: false };
    throw error;
  }
  const open = await openConversation(db, member, id);
  const send = emailSender("Chat transcript not sent");
  if (!open || !send || open.messages.length === 0) return { ok: true, emailed: false };
  const lines = open.messages.map((m) => ({ who: m.fromStaff ? "StudyNest" : m.senderId === me.id ? "You" : (m.senderName ?? "Member"), at: when(m.createdAt), body: m.body }));
  const text = lines.map((l) => `${l.at}, ${l.who}:\n${l.body}`).join("\n\n");
  const html = lines.map((l) => `<p><strong>${escapeHtml(l.who)}</strong> <span style="color:#52525b">${escapeHtml(l.at)}</span><br>${escapeHtml(l.body).replace(/\n/g, "<br>")}</p>`).join("");
  const first = me.name.split(" ")[0] ?? me.name;
  const sent = await send({
    to: me.email,
    subject: "Your chat with StudyNest",
    text: `Hi ${first},\n\nHere's a copy of your chat with the StudyNest team.\n\n${text}\n\nStudyNest`,
    html: `<p>Hi ${escapeHtml(first)},</p><p>Here's a copy of your chat with the StudyNest team.</p>${html}<p>StudyNest</p>`,
  })
    .then(() => true)
    .catch(() => {
      console.error("Chat transcript not sent");
      return false;
    });
  return { ok: true, emailed: sent };
}

export async function rateChatAction(conversationId: number, rating: "good" | "bad") {
  const me = await requireUser();
  if (rating !== "good" && rating !== "bad") return;
  await rateChat(getDb(), { id: me.id, roles: memberOf(me.roles) }, Number(conversationId), rating).catch((error: unknown) => {
    if (!(error instanceof MessagingError)) throw error;
  });
}
