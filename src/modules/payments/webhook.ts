// Stripe webhook signatures (D-063). Stripe signs each event: header
// "t=<unix>,v1=<hex hmac>", HMAC-SHA256 of "<t>.<raw body>" with the endpoint secret.
// We still never trust an event's contents for money: it only tells us which payment
// to look up, and confirmPayment asks Stripe itself.
import { createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATURE_TOLERANCE_SECONDS = 300;

export function signStripePayload(payload: string, secret: string, t: number): string {
  return createHmac("sha256", secret).update(`${t}.${payload}`, "utf8").digest("hex");
}

/** True when the header carries a valid, recent signature from any of the secrets. */
export function verifyStripeSignature(payload: string, header: string | null, secrets: string[], now = Date.now()): boolean {
  if (!header || !secrets.length || header.length > 2000) return false;
  const parts = header.split(",").map((p) => p.split("=", 2) as [string, string | undefined]);
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  if (!Number.isSafeInteger(t) || Math.abs(now / 1000 - t) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const given = parts.filter(([k, v]) => k === "v1" && v && /^[0-9a-f]{64}$/.test(v)).map(([, v]) => Buffer.from(v!, "hex"));
  return secrets.some((secret) => {
    const wanted = Buffer.from(signStripePayload(payload, secret, t), "hex");
    return given.some((g) => g.length === wanted.length && timingSafeEqual(g, wanted));
  });
}

export type WebhookHint =
  | { kind: "rent"; chargeId: number; sessionId: string }
  | { kind: "feature"; featureId: number; sessionId: string }
  | { kind: "invoice"; invoiceId: number; sessionId: string }
  | { kind: "ignore" };

/** Which payment an event is about. Only completed Checkout sessions matter. */
export function webhookHint(event: unknown): WebhookHint {
  const e = event as { type?: unknown; data?: { object?: { id?: unknown; metadata?: Record<string, unknown> | null } } };
  if (e?.type !== "checkout.session.completed" && e?.type !== "checkout.session.async_payment_succeeded") return { kind: "ignore" };
  const obj = e.data?.object;
  const sessionId = typeof obj?.id === "string" && /^cs_(test_)?[A-Za-z0-9]+$/.test(obj.id) ? obj.id : null;
  if (!sessionId) return { kind: "ignore" };
  const rent = Number(obj?.metadata?.rent_charge_id);
  if (Number.isSafeInteger(rent) && rent > 0) return { kind: "rent", chargeId: rent, sessionId };
  const feature = Number(obj?.metadata?.feature_id);
  if (Number.isSafeInteger(feature) && feature > 0) return { kind: "feature", featureId: feature, sessionId };
  const invoice = Number(obj?.metadata?.fee_invoice_id);
  if (Number.isSafeInteger(invoice) && invoice > 0) return { kind: "invoice", invoiceId: invoice, sessionId };
  return { kind: "ignore" };
}
