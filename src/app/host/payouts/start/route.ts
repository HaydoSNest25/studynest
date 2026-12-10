import { stripeLogDetail } from "@/modules/payouts/stripe";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { siteConfig } from "@/lib/site";
import { requireUser } from "@/modules/auth/server";
import { getPayoutAccount } from "@/modules/payouts/payouts";
import { payoutsClient } from "@/modules/payouts/server";

// Sends a host to Stripe's own onboarding pages for the account they already
// have. Stripe also sends people back here if a link expires, so this only ever
// makes a fresh single-use link; it never creates accounts (that's a form post).
export async function GET() {
  const me = await requireUser({ roles: ["host"] });
  const stripe = payoutsClient();
  const account = stripe ? await getPayoutAccount(getDb(), me.id) : null;
  if (!stripe || !account) redirect("/host");
  const base = siteConfig().url;
  let url: string;
  try {
    url = await stripe.createOnboardingLink({
      accountId: account.stripeAccountId,
      refreshUrl: new URL("/host/payouts/start", base).toString(),
      returnUrl: new URL("/host/payouts/return", base).toString(),
    });
  } catch (error) {
    console.error("Payout onboarding link failed:", stripeLogDetail(error));
    redirect(`/host?error=${encodeURIComponent("Stripe couldn't be reached. Please try again in a few minutes.")}`);
  }
  return Response.redirect(url, 303);
}
