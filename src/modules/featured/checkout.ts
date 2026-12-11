// Stripe Checkout for featured rooms (D-040). Unlike rent, this is StudyNest's own sale,
// so it's charged on StudyNest's Stripe account (no connected account). TEST MODE ONLY:
// stripeCaller refuses live keys.
import { StripeError, stripeCaller, type StripeCall } from "@/modules/payouts/stripe";

export type FeatureSession = { id: string; url: string | null; paid: boolean; featureId: number | null; amountCents: number | null };

export type FeatureCheckout = {
  create(input: { featureId: number; amountCents: number; name: string; successUrl: string; cancelUrl: string }): Promise<FeatureSession>;
  retrieve(sessionId: string): Promise<FeatureSession>;
};

type RawSession = { id: string; url?: string | null; payment_status?: string; amount_total?: number | null; currency?: string | null; metadata?: Record<string, string> | null };

const SESSION_ID = /^cs_(test_)?[A-Za-z0-9]+$/;

function toSession(raw: RawSession): FeatureSession {
  if (!SESSION_ID.test(raw.id)) throw new StripeError("Stripe returned an unexpected checkout session", 502);
  const featureId = Number(raw.metadata?.feature_id);
  return {
    id: raw.id,
    url: raw.url ?? null,
    paid: raw.payment_status === "paid" && (raw.currency ?? "aud") === "aud",
    featureId: Number.isSafeInteger(featureId) && featureId > 0 ? featureId : null,
    amountCents: Number.isSafeInteger(raw.amount_total) ? raw.amount_total! : null,
  };
}

export function featureCheckout(secretKey: string, fetchImpl: typeof fetch = fetch): FeatureCheckout {
  const call: StripeCall = stripeCaller(secretKey, fetchImpl);
  return {
    async create(input) {
      const raw = await call<RawSession>(
        "POST",
        "/v1/checkout/sessions",
        {
          mode: "payment",
          "line_items[0][quantity]": "1",
          "line_items[0][price_data][currency]": "aud",
          "line_items[0][price_data][unit_amount]": String(input.amountCents),
          "line_items[0][price_data][product_data][name]": input.name.slice(0, 120),
          "payment_intent_data[description]": input.name.slice(0, 120),
          "metadata[feature_id]": String(input.featureId),
          client_reference_id: `feature_${input.featureId}`,
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
        },
        `feature_${input.featureId}`,
      );
      return toSession(raw);
    },
    async retrieve(sessionId) {
      if (!SESSION_ID.test(sessionId)) throw new StripeError("Unexpected Stripe id", 400);
      return toSession(await call<RawSession>("GET", `/v1/checkout/sessions/${sessionId}`));
    },
  };
}
