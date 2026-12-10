"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { siteConfig } from "@/lib/site";
import { requireUser } from "@/modules/auth/server";
import { IdentityError, refreshIdentityCheck, startIdentityCheck } from "@/modules/identity/identity";
import { identityClient } from "@/modules/identity/server";
import { StripeError } from "@/modules/payouts/stripe";

const fail = (message: string): never => redirect(`/host?error=${encodeURIComponent(message)}`);

function handle(error: unknown): never {
  if (error instanceof IdentityError) fail(error.message);
  if (error instanceof StripeError) {
    console.error("Stripe Identity request failed:", error.message);
    fail("Stripe couldn't be reached. Please try again in a few minutes.");
  }
  throw error;
}

// Makes sure the host has a Stripe Identity session, then hands over to
// /host/identity/start, which sends the browser to Stripe. Two steps because the
// site's security policy only lets forms submit to StudyNest itself.
export async function beginIdentityCheck() {
  const me = await requireUser({ roles: ["host"] });
  const stripe = identityClient() ?? fail("ID checks with Stripe aren't switched on yet.");
  try {
    await startIdentityCheck(getDb(), stripe, {
      userId: me.id,
      returnUrl: new URL("/host/identity/return", siteConfig().url).toString(),
    });
  } catch (error) {
    handle(error);
  }
  redirect("/host/identity/start");
}

export async function checkIdentityStatus() {
  const me = await requireUser({ roles: ["host"] });
  const stripe = identityClient() ?? fail("ID checks with Stripe aren't switched on yet.");
  try {
    await refreshIdentityCheck(getDb(), stripe, me.id);
  } catch (error) {
    handle(error);
  }
  redirect("/host?identity=checked");
}
