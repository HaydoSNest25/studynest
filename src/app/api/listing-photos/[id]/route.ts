import { getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/server";
import { photoForViewer } from "@/modules/photos/listing-photos";
import { photoStore } from "@/modules/photos/store";

// Streams one listing photo after checking the signed-in person may see it.
// Photos are never public URLs; the browser may keep its own copy but must check back.
export async function GET(request: Request, ctx: RouteContext<"/api/listing-photos/[id]">) {
  const id = Number((await ctx.params).id);
  const user = await getCurrentUser();
  if (!Number.isSafeInteger(id) || id <= 0) return new Response("Not found", { status: 404 });
  // Staff powers count only once their authenticator app is on, as everywhere else.
  const roles = user ? (user.twoFactorEnabled ? user.roles : user.roles.filter((r) => r !== "staff" && r !== "admin")) : [];
  // Signed-out visitors may see photos of live rooms only (checked inside photoForViewer).
  const photo = await photoForViewer(getDb(), id, { id: user?.id ?? "", roles });
  const store = photoStore();
  if (!photo || !store) return new Response("Not found", { status: 404 });
  const file = await store.get(photo.storageKey, request.headers.get("if-none-match") ?? undefined);
  const headers = { "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff" };
  if (file === "not-modified") return new Response(null, { status: 304, headers });
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(file.stream, {
    headers: { ...headers, "Content-Type": "image/jpeg", ...(file.etag ? { ETag: file.etag } : {}) },
  });
}
