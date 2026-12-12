"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { paymentDetailsSchema, savePaymentDetails, startInvoicePayment } from "@/modules/bookings/offline";
import { BookingError } from "@/modules/bookings/bookings";
import { billingStripeClient, invoiceCheckoutClient } from "@/modules/bookings/server";
import { BillingMethodError, getBillingMethod, isActive, startBillingSetup } from "@/modules/billing/methods";
import { siteConfig } from "@/lib/site";
import { stripeLogDetail } from "@/modules/payouts/stripe";

export async function savePaymentDetailsAction(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  const parsed = paymentDetailsSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect(`/host/payments?error=${encodeURIComponent(parsed.error.issues[0]!.message)}#direct`);
  // Rent paid straight to the host means StudyNest invoices its fee, so a card or direct
  // debit must be on file first (D-064, as changed 12 Dec). Rent through Stripe doesn't need one.
  const offering = Boolean(parsed.data.bsb || parsed.data.centrepayReference);
  if (offering && billingStripeClient()) {
    const method = await getBillingMethod(getDb(), me.id);
    if (!isActive(method)) {
      redirect(`/host/payments?error=${encodeURIComponent("To take rent by bank transfer or Centrepay, first add a card or direct debit for StudyNest's fee, above.")}#direct`);
    }
  }
  await savePaymentDetails(getDb(), me.id, parsed.data);
  redirect("/host/payments?direct=1#direct");
}

/** Opens a Stripe card payment page for one of the host's fee invoices (test mode, D-063). */
export async function payInvoiceAction(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  const checkout = invoiceCheckoutClient();
  if (!checkout) redirect(`/host/payments?error=${encodeURIComponent("Card payments aren't switched on yet.")}#invoices`);
  let url: string;
  try {
    url = await startInvoicePayment(getDb(), checkout, me.id, Number(form.get("invoiceId")), siteConfig().url.toString().replace(/\/$/, ""));
  } catch (error) {
    if (!(error instanceof BookingError)) console.error("Invoice checkout failed:", stripeLogDetail(error));
    redirect(`/host/payments?error=${encodeURIComponent(error instanceof BookingError ? error.message : "Stripe couldn't open a payment page. Please try again.")}#invoices`);
  }
  redirect(url);
}

/** Opens Stripe's page to add a card or bank account for StudyNest's fees (D-064). */
export async function startBillingSetupAction(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  const stripe = billingStripeClient();
  if (!stripe) redirect(`/host/payments?error=${encodeURIComponent("Card payments aren't switched on yet.")}#billing-method`);
  let url: string;
  try {
    url = await startBillingSetup(getDb(), stripe, { id: me.id, name: me.name, email: me.email }, form.get("consent") === "on", siteConfig().url.toString().replace(/\/$/, ""));
  } catch (error) {
    if (!(error instanceof BillingMethodError)) console.error("Billing setup failed:", stripeLogDetail(error));
    redirect(`/host/payments?error=${encodeURIComponent(error instanceof BillingMethodError ? error.message : "Stripe couldn't open the page. Please try again.")}#billing-method`);
  }
  redirect(url);
}
