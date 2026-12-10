import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { listings, users } from "@/db/schema";
import { formatAud } from "@/lib/money";
import { siteConfig } from "@/lib/site";
import { BookingError, confirmPayment } from "@/modules/bookings/bookings";
import { checkoutClient } from "@/modules/bookings/server";
import { emailSender } from "@/modules/email/server";
import { rentPaidEmail } from "@/modules/email/templates";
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
  if (result.newlyPaid) {
    const send = emailSender("Rent email not sent");
    const [host] = await getDb().select({ email: users.email, name: users.name }).from(users).where(eq(users.id, b.hostId));
    const [l] = await getDb().select({ title: listings.title }).from(listings).where(eq(listings.id, b.listingId));
    if (send && host) {
      const url = new URL(`/bookings/${b.id}`, siteConfig().url).toString();
      await send(rentPaidEmail(host.email, host.name.split(" ")[0] ?? host.name, l?.title ?? "your room", formatAud(result.amountCents), url)).catch(() => console.error("Rent email not sent"));
    }
  }
  redirect(`${page}?${result.paid ? "paid=1" : "pending=1"}`);
}
