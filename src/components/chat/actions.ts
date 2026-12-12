"use server";
// Sends a live chat message from the "Message us" button (D-069).
import { getDb } from "@/db";
import { siteConfig } from "@/lib/site";
import { requireUser } from "@/modules/auth/server";
import { teamNotifier } from "@/modules/email/server";
import { teamMessageEmail } from "@/modules/email/templates";
import { sendChat, teamOnline } from "@/modules/messaging/live-chat";
import { MessagingError, replySchema } from "@/modules/messaging/messaging";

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
