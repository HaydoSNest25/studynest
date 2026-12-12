import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { BookingError, confirmPayment } from "@/modules/bookings/bookings";
import { checkoutClient } from "@/modules/bookings/server";
import { notifyRentPaid } from "@/modules/bookings/notify";
import { stripeLogDetail } from "@/modules/payouts/stripe";

// Where Stripe sends the payer back to. Coming back proves nothing, so we ask
// Stripe whether the payment went through before recording it.
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const chargeId = Number(q.get("charge"));
  const session = q.get("session") ?? undefined;
  const checkout = checkoutClient();
  if (!checkout || !Number.isSafeInteger(chargeId) || chargeId <= 0) redirect("/");
  let result;
  try {
    result = await confirmPayment(getDb(), checkout, chargeId, session);
  } catch (error) {
    if (!(error instanceof BookingError)) console.error("Rent payment check failed:", stripeLogDetail(error));
    redirect(`/?error=${encodeURIComponent("We couldn't confirm that payment yet. If money left your account, it will show on the booking soon.")}`);
  }
  const b = result.booking;
  const page = q.get("via") === "link" ? `/pay/${b.payToken}` : `/bookings/${b.id}`;
  if (result.newlyPaid) await notifyRentPaid(b, result.amountCents);
  redirect(`${page}?${result.paid ? "paid=1" : "pending=1"}`);
}
