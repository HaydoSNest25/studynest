// Where Stripe sends a host back after adding a card or bank account (D-064). Coming
// back proves nothing, so we read the saved method from Stripe.
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/server";
import { BillingMethodError, finishBillingSetup } from "@/modules/billing/methods";
import { billingStripeClient } from "@/modules/bookings/server";
import { stripeLogDetail } from "@/modules/payouts/stripe";

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  const stripe = billingStripeClient();
  const session = request.nextUrl.searchParams.get("session") ?? "";
  if (!stripe) redirect("/host/payments");
  let saved;
  try {
    saved = await finishBillingSetup(getDb(), stripe, user.id, session);
  } catch (error) {
    if (!(error instanceof BillingMethodError)) console.error("Billing setup check failed:", stripeLogDetail(error));
    redirect(`/host/payments?error=${encodeURIComponent(error instanceof BillingMethodError ? error.message : "We couldn't check that with Stripe. Please try again.")}#billing-method`);
  }
  redirect(`/host/payments?method=${saved ? "saved" : "pending"}#billing-method`);
}
