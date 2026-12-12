// access: signed-in people who can see the conversation (checked below). The message box
// calls this every few seconds while someone types, for the typing dots (D-073).
import { getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/server";
import { touchPresence } from "@/modules/messaging/live-chat";
import { canViewConversation } from "@/modules/messaging/messaging";
import { hasPermission } from "@/modules/security/permissions";

export async function POST(_request: Request, ctx: RouteContext<"/api/messages/[id]/typing">) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "signed out" }, { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return Response.json({ error: "bad request" }, { status: 400 });
  const db = getDb();
  const staffOk = user.hasAuthenticator && (await hasPermission(db, user, "messages"));
  const viewer = { id: user.id, roles: staffOk ? user.roles : user.roles.filter((r) => r !== "staff" && r !== "admin" && r !== "owner") };
  if (!(await canViewConversation(db, viewer, id))) return Response.json({ error: "not found" }, { status: 404 });
  await touchPresence(db, id, user.id, true);
  return new Response(null, { status: 204 });
}
