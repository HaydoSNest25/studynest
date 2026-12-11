import { getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/server";
import { photoStore } from "@/modules/photos/store";
import { studentPhotoForViewer } from "@/modules/students/student-photo";

// Streams a student's profile photo to the student, staff, or a host they have a booking with (D-032).
export async function GET(request: Request, ctx: RouteContext<"/api/student-photos/[studentId]">) {
  const studentId = decodeURIComponent((await ctx.params).studentId);
  const user = await getCurrentUser();
  // Staff powers count only once their authenticator app is on, as everywhere else.
  const roles = user ? (user.hasAuthenticator ? user.roles : user.roles.filter((r) => r !== "staff" && r !== "admin")) : [];
  const key = await studentPhotoForViewer(getDb(), studentId, user ? { id: user.id, roles } : null);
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
