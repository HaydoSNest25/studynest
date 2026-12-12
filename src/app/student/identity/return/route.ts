import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { refreshIdentityCheck } from "@/modules/identity/identity";
import { identityClient } from "@/modules/identity/server";
import { stripeLogDetail } from "@/modules/payouts/stripe";

// Where Stripe sends students back to. Coming back doesn't mean they passed, so ask Stripe.
export async function GET() {
  const me = await requireUser({ roles: ["student"] });
  const stripe = identityClient();
  if (stripe) {
    try {
      await refreshIdentityCheck(getDb(), stripe, me.id, me.id, new Date(), "student");
    } catch (error) {
      console.error("Stripe Identity check failed:", stripeLogDetail(error));
    }
  }
  redirect("/student/identity?checked=1");
}
