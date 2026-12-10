import "server-only";
import { parseEnv } from "@/lib/env";
import { stripeConnect, type StripeConnect } from "./stripe";

/** The Stripe client, or null when STRIPE_SECRET_KEY isn't set (payout setup is then hidden). */
export function payoutsClient(): StripeConnect | null {
  const key = parseEnv(process.env).STRIPE_SECRET_KEY;
  return key ? stripeConnect(key) : null;
}
