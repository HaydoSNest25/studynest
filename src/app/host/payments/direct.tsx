import { Panel } from "@/components/app/app-shell";
import { formatAud } from "@/lib/money";
import type { getPaymentDetails, invoicesForHost } from "@/modules/bookings/offline";
import Link from "next/link";
import { payInvoiceAction, savePaymentDetailsAction } from "./actions";

const field = "block w-full max-w-sm rounded-md border border-zinc-300 bg-surface px-3 py-2";
const shortDate = (iso: string) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

/** Bank and Centrepay details for students who don't pay by card. */
export function DirectPayments({ details }: { details: Awaited<ReturnType<typeof getPaymentDetails>> }) {
  return (
    <Panel title="Bank transfer and Centrepay" icon="wallet" id="direct">
      <p className="mb-4 text-sm text-zinc-700">
        Students can pay you straight by bank transfer, or by Centrepay if you&apos;re registered with Services Australia (free; apply at servicesaustralia.gov.au). You confirm each payment when it arrives, and StudyNest sends you an invoice for its fee, due in 14 days. Only your booked students who choose that method see these details.
      </p>
      <form action={savePaymentDetailsAction} className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Account name</span>
          <input name="accountName" maxLength={80} defaultValue={details?.accountName ?? ""} className={field} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">BSB</span>
          <input name="bsb" inputMode="numeric" maxLength={7} defaultValue={details?.bsb ?? ""} className={field} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Account number</span>
          <input name="accountNumber" inputMode="numeric" maxLength={12} defaultValue={details?.accountNumber ?? ""} className={field} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Centrepay reference (optional)</span>
          <input name="centrepayReference" maxLength={20} defaultValue={details?.centrepayReference ?? ""} className={field} />
        </label>
        <div className="sm:col-span-2">
          <button type="submit" className="rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-hover">Save Details</button>
        </div>
      </form>
    </Panel>
  );
}

export function FeeInvoices({ rows, payTo, accountNumber, cardOn }: { rows: Awaited<ReturnType<typeof invoicesForHost>>; payTo: string | null; accountNumber: string | null; cardOn: boolean }) {
  if (!rows.length) return null;
  const owing = rows.filter((r) => r.i.status === "unpaid").reduce((n, r) => n + r.i.amountCents, 0);
  return (
    <Panel title="StudyNest fee invoices" icon="receipt" id="invoices">
      <p className="mb-3 text-sm text-zinc-700">
        Your account {accountNumber}. For rent paid to you by bank transfer or Centrepay. {owing > 0 ? `You owe ${formatAud(owing)}. ` : "All paid, thank you. "}
        {cardOn ? "Pay any invoice by card below, or by bank transfer. " : ""}
        {payTo ? `Bank transfer: pay to ${payTo}, using the invoice number as the reference.` : cardOn ? "" : "Our team will email you how to pay."}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Fee invoices</caption>
          <thead className="text-zinc-600">
            <tr>
              <th scope="col" className="py-1 pr-4 font-medium">Invoice</th>
              <th scope="col" className="py-1 pr-4 font-medium">Room</th>
              <th scope="col" className="py-1 pr-4 font-medium">Due</th>
              <th scope="col" className="py-1 pr-4 text-right font-medium">Amount</th>
              <th scope="col" className="py-1 pr-4 font-medium">Status</th>
              <th scope="col" className="py-1"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {rows.map(({ i, number, title }) => (
              <tr key={i.id}>
                <td className="py-1.5 pr-4 font-mono">{number}</td>
                <td className="py-1.5 pr-4">{title ?? "Room"}</td>
                <td className="py-1.5 pr-4">{shortDate(i.dueOn)}</td>
                <td className="py-1.5 pr-4 text-right tabular-nums">{formatAud(i.amountCents)}</td>
                <td className="py-1.5 pr-4">{i.status === "paid" ? `Paid ${shortDate(i.paidOn!)}` : i.status === "cancelled" ? "Cancelled" : "Unpaid"}</td>
                <td className="py-1.5 text-right whitespace-nowrap">
                  <Link href={`/host/payments/documents/${i.ledgerEntryId}`} className="font-medium text-brand-700 underline">View</Link>
                  {cardOn && i.status === "unpaid" && (
                    <form action={payInvoiceAction} className="ml-3 inline">
                      <input type="hidden" name="invoiceId" value={i.id} />
                      <button type="submit" className="rounded-full bg-brand-600 px-3 py-1 text-xs font-semibold text-white hover:bg-brand-hover">Pay {formatAud(i.amountCents)} by Card</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
