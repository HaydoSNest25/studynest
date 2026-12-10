"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { BookingError } from "@/modules/bookings/bookings";
import { markInvoicePaid } from "@/modules/bookings/offline";

export async function markInvoicePaidAction(form: FormData) {
  const me = await requireUser({ roles: ["staff", "admin"] });
  try {
    await markInvoicePaid(getDb(), me, Number(form.get("invoiceId")), String(form.get("paidOn") ?? ""));
  } catch (error) {
    if (error instanceof BookingError) redirect(`/admin/payment-watch?error=${encodeURIComponent(error.message)}`);
    throw error;
  }
  redirect("/admin/payment-watch?ok=1");
}
