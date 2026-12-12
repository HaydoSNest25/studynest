// Paying a StudyNest fee invoice by card (D-063). StudyNest's own sale, so it's charged
// on StudyNest's Stripe account. TEST MODE ONLY: stripeCaller refuses live keys.
import { StripeError, stripeCaller, type StripeCall } from "@/modules/payouts/stripe";

export type InvoiceSession = { id: string; url: string | null; paid: boolean; invoiceId: number | null; amountCents: number | null };
export type InvoiceCheckout = {
  create(input: { invoiceId: number; amountCents: number; name: string; successUrl: string; cancelUrl: string; idempotencyKey: string }): Promise<InvoiceSession>;
  retrieve(sessionId: string): Promise<InvoiceSession>;
};

type RawSession = { id: string; url?: string | null; payment_status?: string; amount_total?: number | null; currency?: string | null; metadata?: Record<string, string> | null };
const SESSION_ID = /^cs_(test_)?[A-Za-z0-9]+$/;

function toSession(raw: RawSession): InvoiceSession {
  if (!SESSION_ID.test(raw.id)) throw new StripeError("Stripe returned an unexpected checkout session", 502);
  const invoiceId = Number(raw.metadata?.fee_invoice_id);
  return {
    id: raw.id,
    url: raw.url ?? null,
    paid: raw.payment_status === "paid" && (raw.currency ?? "aud") === "aud",
    invoiceId: Number.isSafeInteger(invoiceId) && invoiceId > 0 ? invoiceId : null,
    amountCents: Number.isSafeInteger(raw.amount_total) ? raw.amount_total! : null,
  };
}

export function invoiceCheckout(secretKey: string, fetchImpl: typeof fetch = fetch): InvoiceCheckout {
  const call: StripeCall = stripeCaller(secretKey, fetchImpl);
  return {
    async create(input) {
      return toSession(
        await call<RawSession>(
          "POST",
          "/v1/checkout/sessions",
          {
            mode: "payment",
            "line_items[0][quantity]": "1",
            "line_items[0][price_data][currency]": "aud",
            "line_items[0][price_data][unit_amount]": String(input.amountCents),
            "line_items[0][price_data][product_data][name]": input.name.slice(0, 120),
            "payment_intent_data[description]": input.name.slice(0, 120),
            "metadata[fee_invoice_id]": String(input.invoiceId),
            client_reference_id: `fee_invoice_${input.invoiceId}`,
            success_url: input.successUrl,
            cancel_url: input.cancelUrl,
          },
          input.idempotencyKey,
        ),
      );
    },
    async retrieve(sessionId) {
      if (!SESSION_ID.test(sessionId)) throw new StripeError("Unexpected Stripe ids", 400);
      return toSession(await call<RawSession>("GET", `/v1/checkout/sessions/${sessionId}`));
    },
  };
}
