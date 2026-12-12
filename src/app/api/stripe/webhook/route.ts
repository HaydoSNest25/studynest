// access: Stripe only. No user; every request must carry a valid Stripe signature (D-063).
// The event is only a hint: we look the payment up with Stripe before recording anything.
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { listingFeatures } from "@/db/schema";
import { parseEnv } from "@/lib/env";
import { BookingError, confirmPayment } from "@/modules/bookings/bookings";
import { notifyRentPaid } from "@/modules/bookings/notify";
import { checkoutClient, invoiceCheckoutClient } from "@/modules/bookings/server";
import { confirmInvoicePayment } from "@/modules/bookings/offline";
import { confirmFeature, FeatureError } from "@/modules/featured/featured";
import { featureCheckoutClient } from "@/modules/featured/server";
import { verifyStripeSignature, webhookHint } from "@/modules/payments/webhook";
import { stripeLogDetail } from "@/modules/payouts/stripe";

const MAX_BODY = 512 * 1024;

export async function POST(request: Request) {
  const env = parseEnv(process.env);
  const secrets = [env.STRIPE_WEBHOOK_SECRET, env.STRIPE_CONNECT_WEBHOOK_SECRET].filter((s): s is string => Boolean(s));
  if (!secrets.length) return new Response("Webhooks are not set up", { status: 503 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return new Response("Too large", { status: 413 });
  const body = await request.text();
  if (body.length > MAX_BODY || !verifyStripeSignature(body, request.headers.get("stripe-signature"), secrets)) {
    return new Response("Bad signature", { status: 400 });
  }
  let event: unknown;
  try {
    event = JSON.parse(body);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  const hint = webhookHint(event);
  const db = getDb();
  try {
    if (hint.kind === "rent") {
      const checkout = checkoutClient();
      if (checkout) {
        const result = await confirmPayment(db, checkout, hint.chargeId, hint.sessionId);
        if (result.newlyPaid) await notifyRentPaid(result.booking, result.amountCents);
      }
    } else if (hint.kind === "invoice") {
      const checkout = invoiceCheckoutClient();
      if (checkout) await confirmInvoicePayment(db, checkout, hint.invoiceId, hint.sessionId);
    } else if (hint.kind === "feature") {
      const checkout = featureCheckoutClient();
      const [f] = await db.select({ hostId: listingFeatures.hostId }).from(listingFeatures).where(eq(listingFeatures.id, hint.featureId));
      if (checkout && f) await confirmFeature(db, checkout, { hostId: f.hostId, featureId: hint.featureId, sessionId: hint.sessionId });
    }
  } catch (error) {
    if (error instanceof BookingError || error instanceof FeatureError) {
      console.warn(`Stripe webhook: ${error.message}`);
      return Response.json({ received: true });
    }
    // Stripe retries on a 5xx, which is what we want for a passing outage.
    console.error("Stripe webhook failed:", stripeLogDetail(error));
    return new Response("Try again", { status: 500 });
  }
  return Response.json({ received: true });
}
