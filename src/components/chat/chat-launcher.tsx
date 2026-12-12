// Fills in who's asking when they're signed in, so they only type the message.
import { getCurrentUser } from "@/modules/auth/server";
import { ChatWidget } from "./chat-widget";

export async function ChatLauncher() {
  const user = await getCurrentUser().catch(() => null);
  if (!user) return <ChatWidget />;
  const topic = user.roles.includes("host") ? "hosting" : user.roles.includes("student") ? "student" : "other";
  // Students and hosts chat live with the team; their chats also show in Messages.
  const inboxHref = user.roles.includes("student") ? "/student/messages" : user.roles.includes("host") ? "/host/messages" : undefined;
  return <ChatWidget name={user.name} email={user.email} topic={topic} inboxHref={inboxHref} />;
}
