import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { requireUser } from "@/modules/auth/server";
import { getBillingDetails } from "@/modules/billing/billing";
import { bookingRef, getBooking } from "@/modules/bookings/bookings";
import { sydneyToday } from "@/modules/ledger/ledger";
import { businessDetails, formatAbn } from "@/modules/ledger/server";
import { TaxDocument } from "@/components/documents/tax-document";
import { PrintButton } from "@/app/host/payments/print-button";
import { longDate } from "@/app/host/payments/format";

export const metadata: Metadata = { title: "Rent receipt · StudyNest" };

const METHOD = { card: "Card, through StudyNest (Stripe)", bank_transfer: "Bank transfer to the host", centrepay: "Centrepay to the host" } as const;
const lastNight = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

// A rent receipt for one paid amount (D-062). The host supplies the room, so the
// receipt is in the host's name; StudyNest issues it for them as the platform.
export default function RentReceiptPage(props: PageProps<"/bookings/[id]/receipts/[chargeId]">) {
  return (
    <Suspense fallback={<div aria-busy className="h-96 animate-pulse rounded-2xl bg-zinc-200/60" />}>
      <Receipt params={props.params} />
    </Suspense>
  );
}

async function Receipt({ params }: Pick<PageProps<"/bookings/[id]/receipts/[chargeId]">, "params">) {
  const me = await requireUser();
  const p = await params;
  const id = Number(p.id);
  const chargeId = Number(p.chargeId);
  if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(chargeId) || chargeId <= 0) notFound();
  const db = getDb();
  const data = await getBooking(db, me, id);
  const charge = data?.charges.find((c) => c.id === chargeId);
  if (!data || !charge || charge.status !== "paid" || !charge.paidAt) notFound();
  const b = data.booking;
  const [hostBilling, payerBilling, [host], [student]] = await Promise.all([
    getBillingDetails(db, b.hostId),
    getBillingDetails(db, b.studentId),
    db.select({ name: users.name, account: users.accountNumber }).from(users).where(eq(users.id, b.hostId)),
    db.select({ name: users.name, account: users.accountNumber }).from(users).where(eq(users.id, b.studentId)),
  ]);
  const business = businessDetails();
  const paidOn = charge.paidAt.toISOString().slice(0, 10);
  const byOrg = b.payer === "organisation" && b.payerName;
  const weekly = Math.round(charge.amountCents / Math.max(charge.weeks, 1));
  const evenWeeks = weekly * charge.weeks === charge.amountCents;
  const card = (charge.method ?? b.paymentMethod) === "card";

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/bookings/${b.id}#pay-title`} className="text-sm font-medium text-brand-700 underline">← Back to the booking</Link>
        <PrintButton />
      </div>
      <TaxDocument
        title="Rent receipt"
        status={{ label: "Paid", tone: "paid" }}
        meta={[
          { label: "Receipt no.", value: `${bookingRef(b.id)}-R${String(charge.seq).padStart(3, "0")}` },
          { label: "Date paid", value: longDate(paidOn) },
          { label: "Booking", value: bookingRef(b.id) },
          { label: "Rent period", value: `${longDate(charge.periodFrom)} to ${longDate(lastNight(charge.periodTo))}` },
        ]}
        from={{
          heading: "Rent received by (host)",
          name: hostBilling.legalName ?? host?.name ?? "Your host",
          lines: [hostBilling.abn && `ABN ${formatAbn(hostBilling.abn)}`, `Host account ${host?.account ?? ""}`, `Issued for the host by ${business.name}${business.abn ? ` (ABN ${formatAbn(business.abn)})` : ""}`],
        }}
        to={{
          heading: "Paid by",
          name: byOrg ? b.payerName! : (payerBilling.legalName ?? student?.name ?? "Student"),
          lines: [
            byOrg && `For ${student?.name ?? "the student"}`,
            !byOrg && payerBilling.abn && `ABN ${formatAbn(payerBilling.abn)}`,
            !byOrg && payerBilling.address,
            `Student account ${student?.account ?? ""}`,
          ],
        }}
        lines={[
          {
            description: `Rent: ${data.title}`,
            detail: `${[data.suburb, data.town].filter(Boolean).join(", ")} · ${longDate(charge.periodFrom)} to ${longDate(lastNight(charge.periodTo))} (last night)`,
            quantity: `${charge.weeks} wk`,
            unitCents: evenWeeks ? weekly : charge.amountCents,
            gstCents: 0,
            totalCents: charge.amountCents,
          },
        ]}
        showGstColumn={false}
        totals={[
          { label: "Rent", cents: charge.amountCents },
          { label: "GST", cents: 0 },
          { label: "Total paid", cents: charge.amountCents, emphasis: true },
          { label: "Balance owing", cents: 0 },
        ]}
        payment={[
          { label: "Payment method", value: METHOD[charge.method ?? b.paymentMethod] },
          { label: "Payment no.", value: `${charge.seq} of ${data.charges.filter((c) => c.status !== "cancelled").length}` },
          ...(card ? [] : [{ label: "Confirmed", value: "Receipt of the money confirmed on StudyNest" }]),
        ]}
        notes={[
          "Rent for residential accommodation is generally input taxed, so no GST is included.",
          card ? "Paid by card through StudyNest straight into the host's account." : "Paid directly to the host and confirmed by them on StudyNest.",
        ]}
        taxNote="This is a rent receipt, not a tax invoice. Keep it as proof of rent paid."
        generatedOn={longDate(sydneyToday())}
      />
    </>
  );
}
