import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { Schedule } from "@/components/bookings/schedule";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { siteConfig } from "@/lib/site";
import { requireUser } from "@/modules/auth/server";
import { bookingRef, getBooking, PLAN_LABEL, STATUS_LABEL } from "@/modules/bookings/bookings";
import { sydneyToday } from "@/modules/ledger/ledger";
import { checkPaymentAction, setPayerAction } from "../actions";

const longDate = (iso: string) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

export default function BookingPage(props: PageProps<"/bookings/[id]">) {
  return (
    <Suspense fallback={<div aria-busy className="h-80 animate-pulse rounded-2xl bg-zinc-200/60" />}>
      <BookingView {...props} />
    </Suspense>
  );
}

async function BookingView({ params, searchParams }: PageProps<"/bookings/[id]">) {
  const me = await requireUser();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const data = await getBooking(getDb(), me, id);
  if (!data) notFound();
  const q = await searchParams;
  const { booking: b, charges, role } = data;
  const open = b.status === "awaiting_payment" || b.status === "confirmed";
  const pending = charges.find((c) => c.status === "due" && c.checkoutSessionId);
  const payLink = new URL(`/pay/${b.payToken}`, siteConfig().url).toString();
  const back = role === "host" ? "/host/bookings" : role === "student" ? "/student/bookings" : "/admin/bookings";

  return (
    <>
      <Link href={back} className="mb-4 inline-block text-sm font-medium text-brand-700 underline">All bookings</Link>
      <PageHeader title={data.title} intro={`${[data.suburb, data.town].filter(Boolean).join(", ")} · Booking ${bookingRef(b.id)}`} />
      <div className="mb-6 space-y-3">
        {typeof q.error === "string" && <Alert>{q.error}</Alert>}
        {q.paid && <Alert tone="info">Payment received. Thank you.{b.status === "confirmed" && role === "student" ? " Your booking is confirmed." : ""}</Alert>}
        {q.pending && <Alert tone="info">Stripe hasn&apos;t confirmed that payment yet. If you finished paying, check again in a minute.</Alert>}
        {q.payer && <Alert tone="info">Saved.</Alert>}
      </div>

      <p role="note" className="mb-6 rounded-xl border-2 border-amber-400 bg-amber-50 p-4 text-amber-950">
        <strong>Test mode.</strong> Payments use Stripe&apos;s test system, so no real money moves. Use Stripe&apos;s test card 4242 4242 4242 4242.
      </p>

      <dl className="mb-8 grid gap-4 rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-3">
        {[
          ["Status", STATUS_LABEL[b.status]],
          ["Stay", `${longDate(b.startsOn)} to ${longDate(b.endsOn)} (${b.weeks} weeks)`],
          ["Rent", `${formatAud(b.weeklyRentCents)} a week, ${formatAud(b.weeklyRentCents * b.weeks)} in total`],
          ["How rent is paid", PLAN_LABEL[b.plan]],
          ["Paid so far", formatAud(data.paidCents)],
          ["Still to pay", formatAud(data.owingCents)],
          ["Who pays", b.payer === "organisation" ? `${b.payerName} (organisation)` : "The student"],
          ...(b.straNumber ? [["NSW short-term rental registration", b.straNumber]] : []),
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-sm text-zinc-500">{k}</dt>
            <dd className="font-medium text-zinc-900">{v}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="pay-title" className="mb-8">
        <h2 id="pay-title" className="mb-3 text-lg font-semibold">Rent payments</h2>
        {role === "student" && open && !data.hostCanTakePayments && (
          <div className="mb-3"><Alert tone="info">Your host is still setting up payments with Stripe. You&apos;ll be able to pay here once they have.</Alert></div>
        )}
        <Schedule
          charges={charges}
          today={sydneyToday()}
          payHref={role === "student" && open && data.hostCanTakePayments ? (c) => `/pay/start?booking=${b.id}&charge=${c}` : undefined}
        />
        {pending && (
          <form action={checkPaymentAction} className="mt-3">
            <input type="hidden" name="bookingId" value={b.id} />
            <input type="hidden" name="chargeId" value={pending.id} />
            <button type="submit" className="text-sm font-medium text-brand-700 underline">Paid already? Check the payment again</button>
          </form>
        )}
        {role === "host" && <p className="mt-3 text-sm text-zinc-600">Rent goes straight to your Stripe account, less StudyNest&apos;s fee. Receipts are in <Link href="/host/payments" className="font-medium text-brand-700 underline">Payments</Link>.</p>}
      </section>

      {role === "student" && open && (
        <section id="payer" aria-labelledby="payer-title" className="rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm">
          <h2 id="payer-title" className="mb-1 text-lg font-semibold">Is someone paying for you?</h2>
          <p className="mb-4 text-sm text-zinc-600">If your university, employer or a placement program pays your rent, tell us who, then send them the pay link. It shows the amounts and the town, not your personal details.</p>
          <form action={setPayerAction} className="space-y-3">
            <input type="hidden" name="bookingId" value={b.id} />
            <fieldset className="space-y-2">
              <legend className="sr-only">Who pays</legend>
              <label className="flex items-center gap-2"><input type="radio" name="payer" value="student" defaultChecked={b.payer === "student"} /> I pay</label>
              <label className="flex items-center gap-2"><input type="radio" name="payer" value="organisation" defaultChecked={b.payer === "organisation"} /> An organisation pays</label>
            </fieldset>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Organisation name (if an organisation pays)</span>
              <input name="payerName" maxLength={120} defaultValue={b.payerName ?? ""} className="block w-full max-w-sm rounded-md border border-zinc-300 bg-surface px-3 py-2" />
            </label>
            <button type="submit" className="rounded-md bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-hover">Save</button>
          </form>
          {b.payer === "organisation" && (
            <div className="mt-5 rounded-lg bg-zinc-50 p-4 ring-1 ring-zinc-200">
              <p className="text-sm font-medium">Pay link for {b.payerName}</p>
              <p className="mt-1 break-all font-mono text-sm">{payLink}</p>
              <p className="mt-1 text-sm text-zinc-600">Anyone with this link can pay the rent, so only send it to the organisation.</p>
            </div>
          )}
        </section>
      )}

      <p className="mt-6 text-sm"><Link href={`/agreements/${b.agreementId}`} className="font-medium text-brand-700 underline">Read the signed agreement</Link></p>
    </>
  );
}
