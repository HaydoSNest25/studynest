import { stripeLogDetail } from "@/modules/payouts/stripe";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { getIdentitySession } from "@/modules/identity/identity";
import { identityClient } from "@/modules/identity/server";

// Sends the host to Stripe's verification page for the session they already have.
// It never creates a session (that's a form post), so a stray link can't spend money.
export async function GET() {
  const me = await requireUser({ roles: ["host"] });
  const stripe = identityClient();
  const row = stripe ? await getIdentitySession(getDb(), me.id) : null;
  if (!stripe || !row) redirect("/host");
  let url: string | null = null;
  try {
    const session = await stripe.retrieveSession(row.stripeSessionId);
    url = session.status === "requires_input" ? session.url : null;
  } catch (error) {
    console.error("Stripe Identity lookup failed:", stripeLogDetail(error));
  }
  if (!url) redirect("/host?identity=checked");
  return Response.redirect(url, 303);
}
