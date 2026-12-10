import "server-only";
import { parseEnv } from "@/lib/env";
import { stripeIdentity, type StripeIdentity } from "./stripe-identity";

/** Stripe Identity, or null when STRIPE_SECRET_KEY isn't set (staff video calls are then the only ID check). */
export function identityClient(): StripeIdentity | null {
  const key = parseEnv(process.env).STRIPE_SECRET_KEY;
  return key ? stripeIdentity(key) : null;
}
