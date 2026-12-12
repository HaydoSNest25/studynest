// Where Stripe sends a host back after paying a fee invoice by card. Coming back proves
// nothing, so we ask Stripe before recording it (D-063).
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/server";
import { BookingError } from "@/modules/bookings/bookings";
import { confirmInvoicePayment } from "@/modules/bookings/offline";
import { invoiceCheckoutClient } from "@/modules/bookings/server";
import { stripeLogDetail } from "@/modules/payouts/stripe";

export async function GET(request: NextRequest, ctx: RouteContext<"/host/payments/invoices/[id]/paid">) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  const id = Number((await ctx.params).id);
  const session = request.nextUrl.searchParams.get("session") ?? "";
  const checkout = invoiceCheckoutClient();
  if (!checkout || !Number.isSafeInteger(id) || id <= 0) redirect("/host/payments#invoices");
  let r: Awaited<ReturnType<typeof confirmInvoicePayment>>;
  try {
    r = await confirmInvoicePayment(getDb(), checkout, id, session);
  } catch (error) {
    if (!(error instanceof BookingError)) console.error("Invoice payment check failed:", stripeLogDetail(error));
    redirect(`/host/payments?error=${encodeURIComponent("We couldn't confirm that payment yet. If money left your account, it will show here soon.")}#invoices`);
  }
  if (r.hostId !== user.id) redirect("/host/payments");
  redirect(`/host/payments?${r.paid ? "invoicePaid=1" : "invoicePending=1"}#invoices`);
}
