import { getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/server";
import { hostPhotoForViewer } from "@/modules/hosts/host-photo";
import { photoStore } from "@/modules/photos/store";

// Streams a host's profile photo to the host or staff. Never a public URL.
export async function GET(request: Request, ctx: RouteContext<"/api/host-photos/[hostId]">) {
  const hostId = decodeURIComponent((await ctx.params).hostId);
  const user = await getCurrentUser();
  if (!user) return new Response("Not found", { status: 404 });
  // Staff powers count only once their authenticator app is on, as everywhere else.
  const roles = user.twoFactorEnabled ? user.roles : user.roles.filter((r) => r !== "staff" && r !== "admin");
  const key = await hostPhotoForViewer(getDb(), hostId, { id: user.id, roles });
  const store = photoStore();
  if (!key || !store) return new Response("Not found", { status: 404 });
  const file = await store.get(key, request.headers.get("if-none-match") ?? undefined);
  const headers = { "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff" };
  if (file === "not-modified") return new Response(null, { status: 304, headers });
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(file.stream, {
    headers: { ...headers, "Content-Type": "image/jpeg", ...(file.etag ? { ETag: file.etag } : {}) },
  });
}
