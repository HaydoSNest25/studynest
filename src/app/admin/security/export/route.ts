import { getDb } from "@/db";
import { auditLog } from "@/db/schema";
import { getCurrentUser } from "@/modules/auth/server";
import { deidentifiedCsv, securityEventsSince } from "@/modules/security/deidentified-export";
import { hasPermission } from "@/modules/security/permissions";

// De-identified security events as a spreadsheet (D-057). Tech job only. ?days=7|30|90|180.
export async function GET(request: Request) {
  const user = await getCurrentUser();
  const db = getDb();
  if (!user?.hasAuthenticator || !(await hasPermission(db, user, "tech"))) return new Response("Not found", { status: 404 });
  const asked = Number(new URL(request.url).searchParams.get("days"));
  const days = [7, 30, 90, 180].includes(asked) ? asked : 30;
  const events = await securityEventsSince(db, days);
  const csv = deidentifiedCsv(events);
  await db.insert(auditLog).values({ actorUserId: user.id, action: "security.export", entityType: "report", entityId: "security", details: { days, rows: events.length } });
  const date = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="studynest-security-deidentified-${days}d-${date}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
