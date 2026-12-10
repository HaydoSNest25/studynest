import Link from "next/link";
import { formatAud } from "@/lib/money";
import { chargeState, type RentCharge } from "@/modules/bookings/bookings";

const shortDate = (iso: string) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const lastNight = (iso: string) => shortDate(new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10));

const STATE: Record<ReturnType<typeof chargeState>, { label: string; cls: string }> = {
  paid: { label: "Paid", cls: "bg-brand-50 text-brand-800" },
  due: { label: "Due today", cls: "bg-amber-100 text-amber-900" },
  overdue: { label: "Overdue", cls: "bg-red-100 text-red-800" },
  upcoming: { label: "Upcoming", cls: "bg-zinc-100 text-zinc-700" },
  cancelled: { label: "Cancelled", cls: "bg-zinc-100 text-zinc-600" },
};

/**
 * The payment schedule. payHref is given only to someone who can pay; only the
 * earliest unpaid amount gets a Pay button (amounts are paid in order).
 */
export function Schedule({ charges, today, payHref }: { charges: RentCharge[]; today: string; payHref?: (chargeId: number) => string }) {
  const next = charges.find((c) => c.status === "due");
  return (
    <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-surface shadow-sm">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Rent payments</caption>
        <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
          <tr>
            <th scope="col" className="px-4 py-2 font-medium">For</th>
            <th scope="col" className="px-4 py-2 font-medium">Due</th>
            <th scope="col" className="px-4 py-2 text-right font-medium">Amount</th>
            <th scope="col" className="px-4 py-2 font-medium">Status</th>
            {payHref && <th scope="col" className="px-4 py-2"><span className="sr-only">Pay</span></th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {charges.map((c) => {
            const s = STATE[chargeState(c, today)];
            return (
              <tr key={c.id}>
                <td className="px-4 py-2">{shortDate(c.periodFrom)} to {lastNight(c.periodTo)}{c.weeks > 1 ? ` (${c.weeks} weeks)` : ""}</td>
                <td className="px-4 py-2">{c.status === "paid" && c.paidAt ? `Paid ${new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone: "Australia/Sydney" }).format(c.paidAt)}` : shortDate(c.dueOn)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{formatAud(c.amountCents)}</td>
                <td className="px-4 py-2"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.cls}`}>{s.label}</span></td>
                {payHref && (
                  <td className="px-4 py-2 text-right">
                    {next?.id === c.id && (
                      <Link href={payHref(c.id)} prefetch={false} className="inline-block rounded-md bg-brand-600 px-3 py-1.5 font-semibold text-white hover:bg-brand-hover">
                        Pay {formatAud(c.amountCents)}
                      </Link>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
