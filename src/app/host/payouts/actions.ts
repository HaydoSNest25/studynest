"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { PayoutError, refreshPayoutStatus, startPayoutSetup } from "@/modules/payouts/payouts";
import { payoutsClient } from "@/modules/payouts/server";
import { StripeError, stripeFailureMessage } from "@/modules/payouts/stripe";

// Buttons live on Hosting and on Payments; send people back to the page they used.
const pageOf = (form?: FormData) => (form?.get("from") === "payments" ? "/host/payments" : "/host");
const failOn = (page: string) => (message: string) => redirect(`${page}?error=${encodeURIComponent(message)}`);

// Creates the host's Stripe account (first time only; later clicks reuse it), then hands over to the
// /host/payouts/start route, which sends the browser to Stripe. Done in two steps
// because the site's security policy only lets forms submit to StudyNest itself.
export async function beginPayoutSetup(form?: FormData) {
  const fail = failOn(pageOf(form));
  const me = await requireUser({ roles: ["host"] });
  const stripe = payoutsClient();
  if (!stripe) fail("Payout setup isn't switched on yet.");
  try {
    await startPayoutSetup(getDb(), stripe!, { userId: me.id, email: me.email });
  } catch (error) {
    if (error instanceof PayoutError) fail(error.message);
    if (error instanceof StripeError) {
      console.error("Payout setup failed:", error.logDetail);
      fail(stripeFailureMessage(error));
    }
    throw error;
  }
  redirect("/host/payouts/start");
}

export async function checkPayoutStatus(form?: FormData) {
  const fail = failOn(pageOf(form));
  const me = await requireUser({ roles: ["host"] });
  const stripe = payoutsClient();
  if (!stripe) fail("Payout setup isn't switched on yet.");
  try {
    await refreshPayoutStatus(getDb(), stripe!, me.id);
  } catch (error) {
    if (error instanceof StripeError || error instanceof PayoutError) {
      console.error("Payout status check failed:", error.message);
      fail("We couldn't check with Stripe just now. Please try again in a few minutes.");
    }
    throw error;
  }
  redirect(`${pageOf(form)}?payouts=checked`);
}
