// Saved payment methods for hosts, on StudyNest's own Stripe account (D-064). Stripe
// keeps the card or bank details; we only ever see ids and a label. TEST MODE ONLY:
// stripeCaller refuses live keys.
import { StripeError, stripeCaller, type StripeCall } from "@/modules/payouts/stripe";

export type SavedMethod = { paymentMethodId: string; type: "card" | "au_becs_debit"; label: string; expires: string | null };
export type ChargeResult = { paymentIntentId: string | null; status: "succeeded" | "processing" | "failed"; reason?: string };

export type BillingStripe = {
  createCustomer(input: { userId: string; name: string; email: string }): Promise<string>;
  /** A Stripe page where the host adds a card or an Australian bank account (direct debit). */
  startSetup(input: { customerId: string; userId: string; successUrl: string; cancelUrl: string }): Promise<{ id: string; url: string | null }>;
  /** The method saved on a finished setup page, or null if it isn't finished. */
  finishSetup(sessionId: string, customerId: string): Promise<SavedMethod | null>;
  charge(input: { customerId: string; paymentMethodId: string; amountCents: number; description: string; metadata: Record<string, string>; idempotencyKey: string }): Promise<ChargeResult>;
  chargeStatus(paymentIntentId: string): Promise<ChargeResult>;
};

const CUSTOMER = /^cus_[A-Za-z0-9]+$/;
const SESSION = /^cs_(test_)?[A-Za-z0-9]+$/;
const PM = /^pm_[A-Za-z0-9]+$/;
const PI = /^pi_[A-Za-z0-9]+$/;

type RawPm = { id: string; type?: string; card?: { brand?: string; last4?: string; exp_month?: number; exp_year?: number }; au_becs_debit?: { last4?: string; bsb_number?: string } };
type RawPi = { id: string; status?: string; last_payment_error?: { code?: string } | null };

const BRANDS: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", amex: "American Express", jcb: "JCB", diners: "Diners Club", unionpay: "UnionPay", discover: "Discover" };

export function describeMethod(pm: RawPm): SavedMethod | null {
  if (!PM.test(pm.id)) return null;
  if (pm.type === "card" && pm.card) {
    const exp = pm.card.exp_month && pm.card.exp_year ? `${pm.card.exp_year}-${String(pm.card.exp_month).padStart(2, "0")}` : null;
    return { paymentMethodId: pm.id, type: "card", label: `${BRANDS[pm.card.brand ?? ""] ?? "Card"} ending ${pm.card.last4 ?? "????"}`, expires: exp };
  }
  if (pm.type === "au_becs_debit" && pm.au_becs_debit) {
    return { paymentMethodId: pm.id, type: "au_becs_debit", label: `Bank account ending ${pm.au_becs_debit.last4 ?? "????"} (direct debit)`, expires: null };
  }
  return null;
}

function result(pi: RawPi): ChargeResult {
  const id = PI.test(pi.id) ? pi.id : null;
  if (pi.status === "succeeded") return { paymentIntentId: id, status: "succeeded" };
  if (pi.status === "processing") return { paymentIntentId: id, status: "processing" };
  return { paymentIntentId: id, status: "failed", reason: pi.last_payment_error?.code ?? pi.status };
}

export function billingStripe(secretKey: string, fetchImpl: typeof fetch = fetch): BillingStripe {
  const call: StripeCall = stripeCaller(secretKey, fetchImpl);
  return {
    async createCustomer({ userId, name, email }) {
      const c = await call<{ id: string }>("POST", "/v1/customers", { name: name.slice(0, 120), email, "metadata[user_id]": userId }, `customer-${userId}`);
      if (!CUSTOMER.test(c.id)) throw new StripeError("Stripe returned an unexpected customer", 502);
      return c.id;
    },
    async startSetup({ customerId, userId, successUrl, cancelUrl }) {
      if (!CUSTOMER.test(customerId)) throw new StripeError("Unexpected customer", 400);
      const s = await call<{ id: string; url?: string | null }>("POST", "/v1/checkout/sessions", {
        mode: "setup",
        customer: customerId,
        currency: "aud",
        "payment_method_types[0]": "card",
        "payment_method_types[1]": "au_becs_debit",
        "metadata[user_id]": userId,
        "setup_intent_data[metadata][user_id]": userId,
        success_url: successUrl,
        cancel_url: cancelUrl,
      });
      if (!SESSION.test(s.id)) throw new StripeError("Stripe returned an unexpected checkout session", 502);
      return { id: s.id, url: s.url ?? null };
    },
    async finishSetup(sessionId, customerId) {
      if (!SESSION.test(sessionId)) throw new StripeError("Unexpected Stripe ids", 400);
      const s = await call<{ customer?: string; status?: string; setup_intent?: { status?: string; payment_method?: RawPm | string | null } | null }>(
        "GET",
        `/v1/checkout/sessions/${sessionId}`,
        { "expand[0]": "setup_intent.payment_method" },
      );
      if (s.customer !== customerId || s.status !== "complete" || s.setup_intent?.status !== "succeeded") return null;
      const pm = s.setup_intent.payment_method;
      if (!pm || typeof pm === "string") return null;
      const method = describeMethod(pm);
      if (method) await call("POST", `/v1/customers/${customerId}`, { "invoice_settings[default_payment_method]": method.paymentMethodId });
      return method;
    },
    async charge({ customerId, paymentMethodId, amountCents, description, metadata, idempotencyKey }) {
      if (!CUSTOMER.test(customerId) || !PM.test(paymentMethodId)) throw new StripeError("Unexpected Stripe ids", 400);
      const params: Record<string, string> = {
        amount: String(amountCents),
        currency: "aud",
        customer: customerId,
        payment_method: paymentMethodId,
        off_session: "true",
        confirm: "true",
        description: description.slice(0, 200),
      };
      for (const [k, v] of Object.entries(metadata)) params[`metadata[${k}]`] = v;
      try {
        return result(await call<RawPi>("POST", "/v1/payment_intents", params, idempotencyKey));
      } catch (error) {
        // A decline or a card that needs the holder present comes back as an error.
        if (error instanceof StripeError && error.status === 402) return { paymentIntentId: null, status: "failed", reason: error.code ?? "declined" };
        throw error;
      }
    },
    async chargeStatus(paymentIntentId) {
      if (!PI.test(paymentIntentId)) throw new StripeError("Unexpected Stripe ids", 400);
      return result(await call<RawPi>("GET", `/v1/payment_intents/${paymentIntentId}`));
    },
  };
}
