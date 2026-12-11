import "server-only";
import { parseEnv } from "@/lib/env";
import { featureCheckout, type FeatureCheckout } from "./checkout";

/** Card payments for featuring, or null when STRIPE_SECRET_KEY isn't set. */
export function featureCheckoutClient(): FeatureCheckout | null {
  const key = parseEnv(process.env).STRIPE_SECRET_KEY;
  return key ? featureCheckout(key) : null;
}
