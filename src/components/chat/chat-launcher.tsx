// Fills in who's asking when they're signed in, so they only type the message.
import { getCurrentUser } from "@/modules/auth/server";
import { ChatWidget } from "./chat-widget";

export async function ChatLauncher() {
  const user = await getCurrentUser().catch(() => null);
  if (!user) return <ChatWidget />;
  const topic = user.roles.includes("host") ? "hosting" : user.roles.includes("student") ? "student" : "other";
  return <ChatWidget name={user.name} email={user.email} topic={topic} />;
}
