"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { BookingError, confirmPayment, getBooking, payerSchema, setPayer } from "@/modules/bookings/bookings";
import { checkoutClient } from "@/modules/bookings/server";
import { stripeLogDetail } from "@/modules/payouts/stripe";

export async function setPayerAction(form: FormData) {
  const me = await requireUser({ roles: ["student"] });
  const id = String(form.get("bookingId") ?? "");
  const back = (q: string): never => redirect(`/bookings/${encodeURIComponent(id)}?${q}#payer`);
  const parsed = payerSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return back(`error=${encodeURIComponent(parsed.error.issues[0]!.message)}`);
  try {
    await setPayer(getDb(), me.id, parsed.data);
  } catch (error) {
    if (error instanceof BookingError) return back(`error=${encodeURIComponent(error.message)}`);
    throw error;
  }
  back("payer=1");
}

/** "I've paid, check again": asks Stripe about the last payment page opened for this amount. */
export async function checkPaymentAction(form: FormData) {
  const me = await requireUser();
  const bookingId = Number(form.get("bookingId"));
  const chargeId = Number(form.get("chargeId"));
  const data = Number.isSafeInteger(bookingId) ? await getBooking(getDb(), me, bookingId) : null;
  if (!data || !data.charges.some((c) => c.id === chargeId)) redirect("/account");
  const checkout = checkoutClient();
  let paid = false;
  if (checkout) {
    try {
      paid = (await confirmPayment(getDb(), checkout, chargeId)).paid;
    } catch (error) {
      if (!(error instanceof BookingError)) console.error("Rent payment check failed:", stripeLogDetail(error));
    }
  }
  redirect(`/bookings/${bookingId}?${paid ? "paid=1" : "pending=1"}`);
}
