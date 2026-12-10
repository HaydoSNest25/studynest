import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { siteConfig } from "@/lib/site";
import { requireUser } from "@/modules/auth/server";
import { BookingError, startPayment, type PayAs } from "@/modules/bookings/bookings";
import { checkoutClient } from "@/modules/bookings/server";
import { stripeLogDetail } from "@/modules/payouts/stripe";

// Opens Stripe's payment page for one rent amount. A link (not a form) so the
// browser may follow the redirect to Stripe under our form-action policy.
// ?charge=ID and either the signed-in student, or &token= from a pay link.
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const chargeId = Number(q.get("charge"));
  const token = q.get("token");
  let as: PayAs;
  let back: string;
  if (token) {
    as = { kind: "link", token };
    back = `/pay/${encodeURIComponent(token)}`;
  } else {
    const me = await requireUser({ roles: ["student"] });
    as = { kind: "student", userId: me.id };
    back = `/bookings/${encodeURIComponent(q.get("booking") ?? "")}`;
  }
  const fail = (message: string): never => redirect(`${back}?error=${encodeURIComponent(message)}`);
  const checkout = checkoutClient();
  if (!checkout) return fail("Card payments aren't switched on yet.");
  if (!Number.isSafeInteger(chargeId) || chargeId <= 0) return fail("That payment isn't there.");
  let url: string;
  try {
    url = await startPayment(getDb(), checkout, chargeId, as, siteConfig().url.toString().replace(/\/$/, ""));
  } catch (error) {
    if (error instanceof BookingError) return fail(error.message);
    console.error("Rent checkout failed:", stripeLogDetail(error));
    return fail("Stripe couldn't be reached. Please try again in a few minutes.");
  }
  return Response.redirect(url, 303);
}
