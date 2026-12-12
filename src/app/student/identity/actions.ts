"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { siteConfig } from "@/lib/site";
import { requireUser } from "@/modules/auth/server";
import { IdentityError, refreshIdentityCheck, startIdentityCheck } from "@/modules/identity/identity";
import { identityClient } from "@/modules/identity/server";
import { StripeError, stripeFailureMessage } from "@/modules/payouts/stripe";

// Student photo ID (D-068): once, before their first application. StudyNest pays.
const fail = (message: string): never => redirect(`/student/identity?error=${encodeURIComponent(message)}`);

function handle(error: unknown): never {
  if (error instanceof IdentityError) fail(error.message);
  if (error instanceof StripeError) {
    console.error("Stripe Identity request failed:", error.logDetail);
    fail(stripeFailureMessage(error));
  }
  throw error;
}

export async function beginStudentIdentity() {
  const me = await requireUser({ roles: ["student"] });
  const stripe = identityClient() ?? fail("ID checks with Stripe aren't switched on yet.");
  try {
    await startIdentityCheck(getDb(), stripe, {
      userId: me.id,
      who: "student",
      returnUrl: new URL("/student/identity/return", siteConfig().url).toString(),
    });
  } catch (error) {
    handle(error);
  }
  redirect("/student/identity/start");
}

export async function checkStudentIdentity() {
  const me = await requireUser({ roles: ["student"] });
  const stripe = identityClient() ?? fail("ID checks with Stripe aren't switched on yet.");
  try {
    await refreshIdentityCheck(getDb(), stripe, me.id, me.id, new Date(), "student");
  } catch (error) {
    handle(error);
  }
  redirect("/student/identity?checked=1");
}
