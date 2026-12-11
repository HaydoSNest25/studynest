import Link from "next/link";
import { DateInput } from "@/components/date-input";
import { Suspense } from "react";
import { PageHeader, Panel } from "@/components/app/app-shell";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { requireUser } from "@/modules/auth/server";
import { invoicesForStaff } from "@/modules/bookings/offline";
import { LATE_DAYS, paymentWatch, UNCONFIRMED_DAYS } from "@/modules/bookings/watch";
import { sydneyToday } from "@/modules/ledger/ledger";
import { markInvoicePaidAction } from "./actions";
import { BrandLoader } from "@/components/brand-loader";

export default function PaymentWatchPage(props: PageProps<"/admin/payment-watch">) {
  return (
    <>
      <PageHeader
        title="Payment watch"
        intro={`Signs that rent may be going around StudyNest, or isn't being paid: rent more than ${LATE_DAYS} days late, bank or Centrepay payments not confirmed by the host after ${UNCONFIRMED_DAYS} days, unpaid fee invoices, bookings cancelled after signing, and bookings moved off card. Nothing happens to anyone automatically: look into each one and talk to the people involved.`}
      />
      <Suspense fallback={<BrandLoader />}>
        <Watch {...props} />
      </Suspense>
    </>
  );
}

async function Watch({ searchParams }: PageProps<"/admin/payment-watch">) {
  await requireUser({ roles: ["staff", "admin"] });
  const q = await searchParams;
  const [items, invoices] = await Promise.all([paymentWatch(getDb()), invoicesForStaff(getDb())]);
  const today = sydneyToday();
  const unpaid = invoices.filter((r) => r.i.status === "unpaid");
  return (
    <div className="space-y-6">
      {q.ok && <Alert tone="info">Invoice marked paid.</Alert>}
      {typeof q.error === "string" && <Alert>{q.error}</Alert>}
      <Panel title={`To look into (${items.length})`} icon="shield">
        {items.length === 0 ? (
          <p className="text-zinc-600">Nothing to look into right now.</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {items.map((it, n) => (
              <li key={`${it.kind}-${it.bookingId}-${n}`} className="py-3">
                <p className="font-medium">{it.kind} · <Link href={`/bookings/${it.bookingId}`} className="text-brand-700 underline">Booking {it.bookingId}{it.title ? `, ${it.title}` : ""}</Link></p>
                <p className="text-sm text-zinc-700">{it.detail} Since {it.since}.</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title={`Unpaid fee invoices (${unpaid.length})`} icon="receipt">
        {unpaid.length === 0 ? (
          <p className="text-zinc-600">No unpaid invoices.</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {unpaid.map(({ i, number, host, account }) => (
              <li key={i.id} className="flex flex-wrap items-end justify-between gap-3 py-3">
                <p className="text-sm">
                  <span className="font-mono">{number}</span> · {host} ({account}) · {formatAud(i.amountCents)} · due {i.dueOn}
                  {i.dueOn < today ? <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">Overdue</span> : null}
                </p>
                <form action={markInvoicePaidAction} className="flex items-end gap-2 text-sm">
                  <input type="hidden" name="invoiceId" value={i.id} />
                  <label>
                    <span className="mb-1 block font-medium">Paid on<span className="sr-only"> for invoice {number}</span></span>
                    <DateInput name="paidOn" required max={today} defaultValue={today} className="rounded-md border border-zinc-300 bg-surface px-2 py-1.5" />
                  </label>
                  <button type="submit" className="rounded-md bg-brand-600 px-3 py-1.5 font-semibold text-white hover:bg-brand-hover">Mark paid</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
