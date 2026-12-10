import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { refreshIdentityCheck } from "@/modules/identity/identity";
import { identityClient } from "@/modules/identity/server";

// Where Stripe sends hosts back to. Coming back doesn't mean they passed, so we
// ask Stripe for the result before showing it.
export async function GET() {
  const me = await requireUser({ roles: ["host"] });
  const stripe = identityClient();
  if (stripe) {
    try {
      await refreshIdentityCheck(getDb(), stripe, me.id);
    } catch (error) {
      console.error("Stripe Identity check failed:", error instanceof Error ? error.message : "unknown");
    }
  }
  redirect("/host?identity=checked");
}
