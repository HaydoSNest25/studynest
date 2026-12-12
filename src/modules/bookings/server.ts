import "server-only";
import { parseEnv } from "@/lib/env";
import { rentCheckout, type RentCheckout } from "./checkout";
import { invoiceCheckout, type InvoiceCheckout } from "./invoice-checkout";
import { billingStripe, type BillingStripe } from "@/modules/billing/stripe-billing";
import { stripeCaller } from "@/modules/payouts/stripe";
import { stripeRefunder, type Refunder } from "./refunds";

/** Card payments for rent, or null when STRIPE_SECRET_KEY isn't set (paying is then switched off). */
export function checkoutClient(): RentCheckout | null {
  const key = parseEnv(process.env).STRIPE_SECRET_KEY;
  return key ? rentCheckout(key) : null;
}

/** Card payments for StudyNest's fee invoices, or null when STRIPE_SECRET_KEY isn't set. */
export function invoiceCheckoutClient(): InvoiceCheckout | null {
  const key = parseEnv(process.env).STRIPE_SECRET_KEY;
  return key ? invoiceCheckout(key) : null;
}

/** Saved cards and direct debits for hosts' fees (D-064), or null when STRIPE_SECRET_KEY isn't set. */
export function billingStripeClient(): BillingStripe | null {
  const key = parseEnv(process.env).STRIPE_SECRET_KEY;
  return key ? billingStripe(key) : null;
}

/** Card refunds on hosts' Stripe accounts (D-072), or null when STRIPE_SECRET_KEY isn't set. */
export function refunderClient(): Refunder | null {
  const key = parseEnv(process.env).STRIPE_SECRET_KEY;
  return key ? stripeRefunder(stripeCaller(key)) : null;
}
