import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Schedule } from "@/components/bookings/schedule";
import { Alert } from "@/components/form";
import { Container } from "@/components/ui";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { bookingRef, getBookingByToken } from "@/modules/bookings/bookings";
import { sydneyToday } from "@/modules/ledger/ledger";

export const metadata: Metadata = { title: "Pay Rent · StudyNest", robots: { index: false, follow: false }, referrer: "no-referrer" };

// A pay link for someone paying on a student's behalf (for example a university for a
// placement). It shows only the amounts, dates, room headline and town.
export default function PayPage(props: PageProps<"/pay/[token]">) {
  return (
    // translate="no": this page holds booking details, which are never sent for translation (D-061).
    <Container className="py-12">
      <div className="max-w-3xl" translate="no">
        <Suspense fallback={<div aria-busy className="h-60 animate-pulse rounded-2xl bg-zinc-200/60" />}>
          <PayView {...props} />
        </Suspense>
      </div>
    </Container>
  );
}

async function PayView({ params, searchParams }: PageProps<"/pay/[token]">) {
  const token = (await params).token;
  const data = await getBookingByToken(getDb(), token);
  if (!data) notFound();
  const q = await searchParams;
  const b = data.booking;
  const open = b.status === "awaiting_payment" || b.status === "confirmed";
  return (
    <>
      <h1 className="font-display text-3xl font-bold tracking-tight">Pay Rent for a Student Stay</h1>
      <p className="mt-2 text-zinc-700">
        {data.title}, {data.town} · Booking {bookingRef(b.id)}
        {b.payerName ? ` · Paid by ${b.payerName}` : ""}
      </p>
      <div className="my-6 space-y-3">
        {typeof q.error === "string" && <Alert>{q.error}</Alert>}
        {q.paid && <Alert tone="info">Payment received. Thank you.</Alert>}
        {q.pending && <Alert tone="info">Stripe hasn&apos;t confirmed that payment yet. Please check back in a minute.</Alert>}
        <p role="note" className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4 text-amber-950">
          <strong>Test mode.</strong> Payments use Stripe&apos;s test system, so no real money moves.
        </p>
      </div>
      <p className="mb-3 text-zinc-700">Still to pay: <strong>{formatAud(data.owingCents)}</strong>. Payments go by card to the host, through Stripe.</p>
      {!data.hostCanTakePayments && open && <div className="mb-3"><Alert tone="info">The host is still setting up payments. Please try again later.</Alert></div>}
      <Schedule charges={data.charges} today={sydneyToday()} payHref={open && data.hostCanTakePayments ? (c) => `/pay/start?token=${encodeURIComponent(token)}&charge=${c}` : undefined} />
    </>
  );
}
