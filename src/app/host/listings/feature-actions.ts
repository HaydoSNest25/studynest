"use server";
// Hosts buy featured time for a live room (D-040). Test payments only.
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { siteConfig } from "@/lib/site";
import { requireUser } from "@/modules/auth/server";
import { FeatureError, orderFeature, startFeatureCheckout } from "@/modules/featured/featured";
import { billingStripeClient } from "@/modules/bookings/server";
import { BillingMethodError, getBillingMethod, isActive, payFeatureWithSavedCard } from "@/modules/billing/methods";
import { featureCheckoutClient } from "@/modules/featured/server";
import { StripeError } from "@/modules/payouts/stripe";

export async function featureRoomAction(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  const listingId = Number(form.get("listingId"));
  const weeks = Number(form.get("weeks"));
  const back = (error: string): never => redirect(`/host/listings/${listingId}?${new URLSearchParams({ featureError: error })}#featured`);
  if (!Number.isSafeInteger(listingId) || listingId <= 0) redirect("/host");
  const checkout = featureCheckoutClient();
  if (!checkout) back("Card payments aren't switched on yet.");
  // A saved card is charged straight away (D-064); otherwise Stripe's payment page.
  const billing = billingStripeClient();
  const method = billing ? await getBillingMethod(getDb(), me.id) : null;
  // Featured rooms are billed to the host's card or direct debit on file (D-064, as changed 12 Dec).
  if (billing && !isActive(method)) back("Add a card or direct debit in Payments first. Featured weeks are charged to it.");
  if (billing && method?.type === "card" && isActive(method) && form.get("useSaved") !== "no") {
    let paid = false;
    try {
      const order = await orderFeature(getDb(), { hostId: me.id, listingId, weeks });
      paid = Boolean(await payFeatureWithSavedCard(getDb(), billing, me.id, order.id));
    } catch (e) {
      if (e instanceof FeatureError || e instanceof BillingMethodError) back(e.message);
      if (e instanceof StripeError) back("Stripe couldn't be reached. Try again in a few minutes.");
      throw e;
    }
    if (paid) redirect(`/host/listings/${listingId}?featured=paid#featured`);
  }
  let url: string;
  try {
    url = await startFeatureCheckout(getDb(), checkout!, { hostId: me.id, listingId, weeks, baseUrl: siteConfig().url.toString().replace(/\/$/, "") });
  } catch (e) {
    if (e instanceof FeatureError) back(e.message);
    if (e instanceof StripeError) {
      console.error("Stripe request failed:", e.message);
      back("Stripe couldn't be reached. Try again in a few minutes.");
    }
    throw e;
  }
  redirect(url);
}
