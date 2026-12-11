"use server";
// Hosts buy featured time for a live room (D-040). Test payments only.
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { siteConfig } from "@/lib/site";
import { requireUser } from "@/modules/auth/server";
import { FeatureError, startFeatureCheckout } from "@/modules/featured/featured";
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
