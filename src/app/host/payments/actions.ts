"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { paymentDetailsSchema, savePaymentDetails } from "@/modules/bookings/offline";

export async function savePaymentDetailsAction(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  const parsed = paymentDetailsSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect(`/host/payments?error=${encodeURIComponent(parsed.error.issues[0]!.message)}#direct`);
  await savePaymentDetails(getDb(), me.id, parsed.data);
  redirect("/host/payments?direct=1#direct");
}
