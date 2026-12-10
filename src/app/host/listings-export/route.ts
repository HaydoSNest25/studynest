import { getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/server";
import { formatAud } from "@/lib/money";
import { toCsv } from "@/modules/exports/csv";
import { listHostListings } from "@/modules/listings/listings";
import { ACCOMMODATION_TYPES, LISTING_STATUS } from "../labels";

// A host's own listings as a spreadsheet (CSV). Street addresses are included: it's their own data.
export async function GET() {
  const user = await getCurrentUser();
  if (!user || !user.roles.includes("host")) return new Response("Not found", { status: 404 });
  const rows = await listHostListings(getDb(), user.id);
  const csv = toCsv(rows, [
    { header: "Listing", value: (l) => l.title ?? "Untitled" },
    { header: "Status", value: (l) => LISTING_STATUS[l.status].label },
    { header: "Type", value: (l) => (l.accommodationType ? ACCOMMODATION_TYPES[l.accommodationType] : "") },
    { header: "Street address", value: (l) => l.streetAddress },
    { header: "Suburb", value: (l) => l.suburb },
    { header: "Town", value: (l) => l.town },
    { header: "Postcode", value: (l) => l.postcode },
    { header: "Student places", value: (l) => l.studentPlaces },
    { header: "Weekly price per student", value: (l) => (l.weeklyPriceCents ? formatAud(l.weeklyPriceCents) : "") },
    { header: "Bills included", value: (l) => l.billsIncluded },
    { header: "Available from", value: (l) => l.availableFrom },
    { header: "Available to", value: (l) => l.availableTo },
    { header: "Last confirmed", value: (l) => l.confirmedAt?.toISOString().slice(0, 10) },
    { header: "Created", value: (l) => l.createdAt.toISOString().slice(0, 10) },
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="studynest-listings-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
