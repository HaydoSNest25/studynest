// access: staff and admins only (checked below). The admin area calls this every minute
// while it's open: it marks the person as around for live chat (D-069) and says how
// many support chats are waiting, so a new one can pop up on screen.
import { getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/server";
import { markStaffSeen, waitingChats } from "@/modules/messaging/live-chat";
import { hasPermission } from "@/modules/security/permissions";

export async function POST() {
  const user = await getCurrentUser();
  if (!user || !(user.roles.includes("staff") || user.roles.includes("admin"))) return Response.json({ error: "not staff" }, { status: 403 });
  const db = getDb();
  if (!user.hasAuthenticator || !(await hasPermission(db, user, "messages"))) return Response.json({ waiting: 0, latest: null });
  await markStaffSeen(db, user.id);
  const w = await waitingChats(db);
  return Response.json({ waiting: w.count, latest: w.latestMessageId, waitedMinutes: w.waitedMinutes }, { headers: { "Cache-Control": "private, no-store" } });
}
