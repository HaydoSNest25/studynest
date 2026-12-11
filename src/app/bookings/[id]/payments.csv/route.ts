import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { sydneyToday } from "@/modules/ledger/ledger";
import { getCurrentUser } from "@/modules/auth/server";
import { chargeState, getBooking } from "@/modules/bookings/bookings";
import { toCsv } from "@/modules/exports/csv";

const STATE = { paid: "Paid", due: "Due today", overdue: "Overdue", upcoming: "Upcoming", cancelled: "Cancelled" } as const;

// Every rent payment for one booking, past and upcoming, as a spreadsheet. Only the
// student, the host and staff can download it (getBooking checks).
export async function GET(_req: Request, ctx: RouteContext<"/bookings/[id]/payments.csv">) {
  const user = await getCurrentUser();
  const id = Number((await ctx.params).id);
  if (!user || !Number.isSafeInteger(id) || id <= 0) return new Response("Not found", { status: 404 });
  const data = await getBooking(getDb(), user, id);
  if (!data) return new Response("Not found", { status: 404 });
  const today = sydneyToday();
  const csv = toCsv(data.charges, [
    { header: "Booking", value: () => data.booking.id },
    { header: "From", value: (c) => c.periodFrom },
    { header: "To (last night)", value: (c) => new Date(Date.parse(`${c.periodTo}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10) },
    { header: "Weeks", value: (c) => c.weeks },
    { header: "Due", value: (c) => c.dueOn },
    { header: "Amount", value: (c) => formatAud(c.amountCents) },
    { header: "Status", value: (c) => STATE[chargeState(c, today)] },
    { header: "Paid on", value: (c) => c.paidAt?.toISOString().slice(0, 10) },
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="studynest-rent-booking-${data.booking.id}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
