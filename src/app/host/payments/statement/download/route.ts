import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { getCurrentUser } from "@/modules/auth/server";
import { toCsv } from "@/modules/exports/csv";
import { KIND_LABEL, listHostEntries, type LedgerRow } from "@/modules/ledger/ledger";
import { fyFromParam } from "../fy";

// A host's statement for one financial year as a spreadsheet (CSV).
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || !user.roles.includes("host")) return new Response("Not found", { status: 404 });
  const fy = fyFromParam(new URL(request.url).searchParams.get("fy") ?? undefined);
  if (!fy) return new Response("Not found", { status: 404 });
  const rows = await listHostEntries(getDb(), user.id, fy);
  const csv = toCsv<LedgerRow>(rows, [
    { header: "Date", value: (r) => r.occurredOn },
    { header: "Document number", value: (r) => r.documentNumber },
    { header: "Type", value: (r) => KIND_LABEL[r.kind] },
    { header: "Description", value: (r) => r.description },
    // Two columns rather than negative numbers: spreadsheets treat a leading "-" warily.
    { header: "Paid to StudyNest (AUD)", value: (r) => (r.signedCents < 0 ? formatAud(-r.signedCents) : "") },
    { header: "Received (AUD)", value: (r) => (r.signedCents > 0 ? formatAud(r.signedCents) : "") },
    { header: "GST included (AUD)", value: (r) => formatAud(r.gstCents) },
    { header: "Paid by / with", value: (r) => r.paymentMethod },
    { header: "Cancelled by", value: (r) => r.cancelledBy },
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="studynest-statement-${fy.start}-${fy.start + 1}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
