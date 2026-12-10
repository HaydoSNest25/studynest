import "server-only";
import { parseEnv } from "@/lib/env";
import { rentCheckout, type RentCheckout } from "./checkout";

/** Card payments for rent, or null when STRIPE_SECRET_KEY isn't set (paying is then switched off). */
export function checkoutClient(): RentCheckout | null {
  const key = parseEnv(process.env).STRIPE_SECRET_KEY;
  return key ? rentCheckout(key) : null;
}
