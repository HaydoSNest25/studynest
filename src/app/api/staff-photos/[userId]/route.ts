import { getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/server";
import { staffPhotoKey } from "@/modules/accounts/avatar";
import { photoStore } from "@/modules/photos/store";

// Streams a team member's photo to anyone signed in (D-078): members see it beside chat replies.
export async function GET(request: Request, ctx: RouteContext<"/api/staff-photos/[userId]">) {
  const userId = decodeURIComponent((await ctx.params).userId);
  const user = await getCurrentUser();
  const key = user ? await staffPhotoKey(getDb(), userId) : null;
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
