import { getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/server";
import { messagesSince } from "@/modules/messaging/messaging";
import { hasPermission } from "@/modules/security/permissions";

// Live updates for an open conversation: new messages after ?after=<id>, plus how far
// the other side has read (for "Seen"). Polled by the chat while the tab is visible.
export async function GET(request: Request, ctx: RouteContext<"/api/messages/[id]">) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "signed out" }, { status: 401 });
  const id = Number((await ctx.params).id);
  const after = Number(new URL(request.url).searchParams.get("after") ?? 0);
  if (!Number.isSafeInteger(id) || !Number.isSafeInteger(after) || after < 0) return Response.json({ error: "bad request" }, { status: 400 });
  const db = getDb();
  // Staff powers count only with an authenticator app and the Messages job.
  const staffOk = user.hasAuthenticator && (await hasPermission(db, user, "messages"));
  const viewer = { id: user.id, roles: staffOk ? user.roles : user.roles.filter((r) => r !== "staff" && r !== "admin" && r !== "owner") };
  const result = await messagesSince(db, viewer, id, after);
  if (!result) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json(
    {
      status: result.status,
      theirRead: result.theirRead,
      messages: result.messages.map((m) => ({ ...m, createdAt: m.createdAt.toISOString(), hiddenAt: m.hiddenAt?.toISOString() ?? null })),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
