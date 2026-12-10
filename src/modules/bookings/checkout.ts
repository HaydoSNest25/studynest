// Stripe Checkout for rent (milestone 23, D-022). Each payment is a "direct charge"
// on the host's own Stripe account (D-010): the student pays the host, Stripe's card
// fee is the host's, and StudyNest's fee is taken on the way as an application fee.
// TEST MODE ONLY: stripeCaller refuses live keys.
import { StripeError, stripeCaller, type StripeCall } from "@/modules/payouts/stripe";

export type CheckoutSession = {
  id: string;
  url: string | null;
  paid: boolean;
  paymentIntentId: string | null;
  amountCents: number | null;
  /** StudyNest's fee on the payment, as Stripe will take it. */
  feeCents: number | null;
  chargeId: number | null;
};

export type RentCheckout = {
  create(input: {
    accountId: string;
    chargeId: number;
    amountCents: number;
    feeCents: number;
    name: string;
    successUrl: string;
    cancelUrl: string;
    idempotencyKey: string;
  }): Promise<CheckoutSession>;
  retrieve(accountId: string, sessionId: string): Promise<CheckoutSession>;
};

type RawSession = {
  id: string;
  url?: string | null;
  payment_status?: string;
  payment_intent?: string | { id: string; application_fee_amount?: number | null } | null;
  amount_total?: number | null;
  currency?: string | null;
  metadata?: Record<string, string> | null;
};

const SESSION_ID = /^cs_(test_)?[A-Za-z0-9]+$/;
const ACCOUNT_ID = /^acct_[A-Za-z0-9]+$/;

function toSession(raw: RawSession): CheckoutSession {
  if (!SESSION_ID.test(raw.id)) throw new StripeError("Stripe returned an unexpected checkout session", 502);
  const pi = typeof raw.payment_intent === "string" ? raw.payment_intent : raw.payment_intent?.id ?? null;
  const charge = Number(raw.metadata?.rent_charge_id);
  return {
    id: raw.id,
    url: raw.url ?? null,
    paid: raw.payment_status === "paid" && (raw.currency ?? "aud") === "aud",
    paymentIntentId: pi && /^pi_[A-Za-z0-9]+$/.test(pi) ? pi : null,
    amountCents: Number.isSafeInteger(raw.amount_total) ? raw.amount_total! : null,
    feeCents: typeof raw.payment_intent === "object" && raw.payment_intent && Number.isSafeInteger(raw.payment_intent.application_fee_amount) ? raw.payment_intent.application_fee_amount! : null,
    chargeId: Number.isSafeInteger(charge) && charge > 0 ? charge : null,
  };
}

export function rentCheckout(secretKey: string, fetchImpl: typeof fetch = fetch): RentCheckout {
  const call: StripeCall = stripeCaller(secretKey, fetchImpl);
  return {
    async create(input) {
      if (!ACCOUNT_ID.test(input.accountId)) throw new StripeError("Unexpected Stripe account", 400);
      const raw = await call<RawSession>(
        "POST",
        "/v1/checkout/sessions",
        {
          mode: "payment",
          "line_items[0][quantity]": "1",
          "line_items[0][price_data][currency]": "aud",
          "line_items[0][price_data][unit_amount]": String(input.amountCents),
          "line_items[0][price_data][product_data][name]": input.name.slice(0, 120),
          "payment_intent_data[application_fee_amount]": String(input.feeCents),
          "payment_intent_data[description]": input.name.slice(0, 120),
          "payment_intent_data[metadata][rent_charge_id]": String(input.chargeId),
          "metadata[rent_charge_id]": String(input.chargeId),
          client_reference_id: `rent_charge_${input.chargeId}`,
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
        },
        input.idempotencyKey,
        input.accountId,
      );
      return toSession(raw);
    },
    async retrieve(accountId, sessionId) {
      if (!ACCOUNT_ID.test(accountId) || !SESSION_ID.test(sessionId)) throw new StripeError("Unexpected Stripe ids", 400);
      return toSession(await call<RawSession>("GET", `/v1/checkout/sessions/${sessionId}`, { "expand[0]": "payment_intent" }, undefined, accountId));
    },
  };
}
