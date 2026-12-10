import { stripeLogDetail } from "@/modules/payouts/stripe";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { refreshPayoutStatus } from "@/modules/payouts/payouts";
import { payoutsClient } from "@/modules/payouts/server";

// Where Stripe sends hosts back to. Coming back doesn't mean they finished, so we
// ask Stripe for the real status before showing it.
export async function GET() {
  const me = await requireUser({ roles: ["host"] });
  const stripe = payoutsClient();
  if (stripe) {
    try {
      await refreshPayoutStatus(getDb(), stripe, me.id);
    } catch (error) {
      console.error("Payout status check failed:", stripeLogDetail(error));
    }
  }
  redirect("/host?payouts=checked");
}
