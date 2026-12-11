import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { AU_STATES, type AuState } from "@/lib/au-states";
import { areaAnalytics, campusAnalytics, filterAreas, GAP_LABEL, sortAreas } from "@/modules/admin/supply-analytics";
import { getCurrentUser } from "@/modules/auth/server";
import { toCsv } from "@/modules/exports/csv";
import { hasPermission } from "@/modules/security/permissions";
import { auditLog } from "@/db/schema";

// Supply and demand as a spreadsheet: one row per town (?view=towns, default) or per campus
// (?view=campuses), with the same state filter as the page. Counts only, no personal data.
export async function GET(request: Request) {
  const user = await getCurrentUser();
  const db = getDb();
  if (!user?.hasAuthenticator || !(await hasPermission(db, user, "campuses"))) return new Response("Not found", { status: 404 });
  const params = new URL(request.url).searchParams;
  const raw = params.get("state");
  const state = raw === "Unknown" || (raw && (AU_STATES as readonly string[]).includes(raw)) ? (raw as AuState | "Unknown") : undefined;
  const date = new Date().toISOString().slice(0, 10);
  const money = (c: number | null) => (c == null ? "" : formatAud(c));
  let csv: string;
  let name: string;
  if (params.get("view") === "campuses") {
    const rows = (await campusAnalytics(db)).filter((r) => !state || (r.state ?? "Unknown") === state);
    csv = toCsv(rows, [
      { header: "Institution", value: (r) => r.institution },
      { header: "Campus", value: (r) => r.name },
      { header: "Town", value: (r) => r.town },
      { header: "State", value: (r) => r.state ?? "Unknown" },
      { header: "Students who chose it", value: (r) => r.studentsChoosing },
      { header: "Live places within 10 km", value: (r) => r.placesWithin10km },
      { header: "Gap (students minus places)", value: (r) => r.gap },
      { header: "Status", value: (r) => GAP_LABEL[r.status] },
      { header: "Median weekly price within 10 km", value: (r) => money(r.medianWeeklyCentsNearby) },
    ]);
    name = `studynest-supply-campuses-${date}.csv`;
  } else {
    const rows = sortAreas(filterAreas(await areaAnalytics(db), { state }), "gap");
    csv = toCsv(rows, [
      { header: "Town", value: (r) => r.town },
      { header: "State", value: (r) => r.state ?? "Unknown" },
      { header: "Students looking", value: (r) => r.studentsLooking },
      { header: "Places live", value: (r) => r.placesLive },
      { header: "Gap (students minus places)", value: (r) => r.gap },
      { header: "Status", value: (r) => GAP_LABEL[r.status] },
      { header: "Rooms live", value: (r) => r.roomsLive },
      { header: "Rooms to review", value: (r) => r.roomsInReview },
      { header: "Approved hosts", value: (r) => r.hostsApproved },
      { header: "Hosts signing up or in review", value: (r) => r.hostsPipeline },
      { header: "Applications (90 days)", value: (r) => r.applications90d },
      { header: "Campuses", value: (r) => r.campuses },
      { header: "Median weekly price", value: (r) => money(r.medianWeeklyCents) },
      { header: "Median student budget", value: (r) => money(r.medianBudgetCents) },
    ]);
    name = `studynest-supply-towns-${date}.csv`;
  }
  await db.insert(auditLog).values({ actorUserId: user.id, action: "supply.export", entityType: "report", entityId: "supply", details: { view: params.get("view") ?? "towns", state: state ?? "all" } });
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store" },
  });
}
