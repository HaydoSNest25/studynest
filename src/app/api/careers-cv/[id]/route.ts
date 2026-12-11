import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { jobApplications } from "@/db/schema";
import { hasPermission } from "@/modules/security/permissions";
import { getCurrentUser } from "@/modules/auth/server";
import { photoStore } from "@/modules/photos/store";

// A job applicant's CV (D-054), for staff with the Careers job only. Never cached.
// Once the application is decided the file is deleted and this returns 404.
export async function GET(_request: Request, ctx: RouteContext<"/api/careers-cv/[id]">) {
  const id = Number((await ctx.params).id);
  const user = await getCurrentUser();
  if (!user || !user.hasAuthenticator || !Number.isSafeInteger(id) || id <= 0) return new Response("Not found", { status: 404 });
  const db = getDb();
  if (!(await hasPermission(db, user, "careers"))) return new Response("Not found", { status: 404 });
  const [row] = await db.select({ key: jobApplications.cvKey, type: jobApplications.cvType }).from(jobApplications).where(eq(jobApplications.id, id));
  const store = photoStore();
  if (!row?.key || !row.type || !store) return new Response("Not found", { status: 404 });
  const file = await store.get(row.key);
  if (!file || file === "not-modified") return new Response("Not found", { status: 404 });
  const pdf = row.type === "application/pdf";
  return new Response(file.stream, {
    headers: {
      "Content-Type": row.type,
      // PDFs open in the browser; Word files download.
      "Content-Disposition": pdf ? "inline" : `attachment; filename="application-${id}.docx"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
