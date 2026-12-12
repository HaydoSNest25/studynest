// access: signed-in students and hosts only (checked below); anyone else learns only
// whether the team is online. Loads the live chat for the "Message us" button (D-069).
import { connection } from "next/server";
import { getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/server";
import { currentChat, teamOnline } from "@/modules/messaging/live-chat";
import { toChat } from "@/components/messages/thread";

export async function GET() {
  await connection();
  const db = getDb();
  const [user, online] = await Promise.all([getCurrentUser().catch(() => null), teamOnline(db)]);
  const member = user && (user.roles.includes("student") || user.roles.includes("host")) ? user : null;
  const headers = { "Cache-Control": "private, no-store" };
  if (!member) return Response.json({ online, member: false }, { headers });
  const chat = await currentChat(db, { id: member.id, roles: member.roles.filter((r) => r === "student" || r === "host") });
  return Response.json(
    {
      online,
      member: true,
      viewerId: member.id,
      chat: chat
        ? { id: chat.conversation.id, messages: toChat(chat.messages), readBefore: chat.readBefore, theirRead: chat.theirRead }
        : null,
    },
    { headers },
  );
}
