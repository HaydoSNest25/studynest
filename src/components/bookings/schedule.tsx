import Link from "next/link";
import { formatAud } from "@/lib/money";
import { chargeState, type RentCharge } from "@/modules/bookings/bookings";
import { Icon } from "@/components/app/icons";

const shortDate = (iso: string) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const lastNight = (iso: string) => shortDate(new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10));

const STATE: Record<ReturnType<typeof chargeState>, { label: string; cls: string }> = {
  paid: { label: "Paid", cls: "bg-brand-50 text-brand-800" },
  due: { label: "Due today", cls: "bg-amber-100 text-amber-900" },
  overdue: { label: "Overdue", cls: "bg-red-100 text-red-800" },
  upcoming: { label: "Upcoming", cls: "bg-zinc-100 text-zinc-700" },
  cancelled: { label: "Cancelled", cls: "bg-zinc-100 text-zinc-600" },
};

export type ScheduleView = "upcoming" | "past" | "all";
export const SCHEDULE_PAGE = 8;

/** Which rows a tab shows, and the page of them. Exported for tests. */
export function scheduleSlice<T extends Pick<RentCharge, "status">>(charges: T[], view: ScheduleView, page: number) {
  const rows = charges.filter((c) => view === "all" || (view === "past" ? c.status === "paid" || c.status === "cancelled" : c.status !== "paid" && c.status !== "cancelled"));
  const pages = Math.max(1, Math.ceil(rows.length / SCHEDULE_PAGE));
  const p = Math.min(Math.max(1, page), pages);
  return { rows: rows.slice((p - 1) * SCHEDULE_PAGE, p * SCHEDULE_PAGE), page: p, pages, total: rows.length };
}

export function parseScheduleView(v: unknown): ScheduleView {
  return v === "past" || v === "all" ? v : "upcoming";
}

/**
 * The payment schedule. payHref is given only to someone who can pay; only the
 * earliest unpaid amount gets a Pay button (amounts are paid in order).
 */
export function Schedule({
  charges,
  today,
  payHref,
  receiptHref,
  nav,
}: {
  charges: RentCharge[];
  today: string;
  payHref?: (chargeId: number) => string;
  /** A link to the printable rent receipt for each paid amount. */
  receiptHref?: (chargeId: number) => string;
  /** Tabs, pages and a download link. Without it every row shows. */
  nav?: { view: ScheduleView; page: number; href: (view: ScheduleView, page: number) => string; csvHref?: string };
}) {
  const next = charges.find((c) => c.status === "due");
  const slice = nav ? scheduleSlice(charges, nav.view, nav.page) : { rows: charges, page: 1, pages: 1, total: charges.length };
  const counts = { upcoming: scheduleSlice(charges, "upcoming", 1).total, past: scheduleSlice(charges, "past", 1).total, all: charges.length };
  const tab = (v: ScheduleView, label: string) => (
    <Link
      key={v}
      href={nav!.href(v, 1)}
      scroll={false}
      aria-current={nav!.view === v ? "page" : undefined}
      className={`rounded-full px-3 py-1.5 text-sm font-semibold ${nav!.view === v ? "bg-brand-600 text-white" : "text-zinc-700 hover:bg-zinc-100"}`}
    >
      {label} <span className={nav!.view === v ? "text-white" : "text-zinc-600"}>{counts[v]}</span>
    </Link>
  );
  return (
    <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-surface shadow-sm">
      {nav && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-3 py-2">
          <nav aria-label="Which payments" className="flex flex-wrap gap-1">
            {tab("upcoming", "Upcoming")}
            {tab("past", "Paid and past")}
            {tab("all", "All")}
          </nav>
          {nav.csvHref && (
            <a href={nav.csvHref} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50" download>
              <Icon name="download" className="size-4" />Download (CSV)
            </a>
          )}
        </div>
      )}
      <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Rent payments</caption>
        <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
          <tr>
            <th scope="col" className="px-4 py-2 font-medium">For</th>
            <th scope="col" className="px-4 py-2 font-medium">Due</th>
            <th scope="col" className="px-4 py-2 text-right font-medium">Amount</th>
            <th scope="col" className="px-4 py-2 font-medium">Status</th>
            {(payHref || receiptHref) && <th scope="col" className="px-4 py-2"><span className="sr-only">Pay or receipt</span></th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {slice.rows.length === 0 && (
            <tr><td colSpan={payHref || receiptHref ? 5 : 4} className="px-4 py-6 text-center text-zinc-600">Nothing here.</td></tr>
          )}
          {slice.rows.map((c) => {
            const s = STATE[chargeState(c, today)];
            return (
              <tr key={c.id}>
                <td className="px-4 py-2">{shortDate(c.periodFrom)} to {lastNight(c.periodTo)}{c.weeks > 1 ? ` (${c.weeks} weeks)` : ""}</td>
                <td className="px-4 py-2">{c.status === "paid" && c.paidAt ? `Paid ${new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone: "Australia/Sydney" }).format(c.paidAt)}` : shortDate(c.dueOn)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{formatAud(c.amountCents)}</td>
                <td className="px-4 py-2"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.cls}`}>{s.label}</span></td>
                {(payHref || receiptHref) && (
                  <td className="px-4 py-2 text-right">
                    {receiptHref && c.status === "paid" && (
                      <Link href={receiptHref(c.id)} prefetch={false} className="font-medium text-brand-700 underline">
                        Receipt
                      </Link>
                    )}
                    {payHref && next?.id === c.id && (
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
      {nav && slice.pages > 1 && (
        <nav aria-label="Payment pages" className="flex items-center justify-between border-t border-zinc-200 px-4 py-2 text-sm">
          <span className="text-zinc-600">
            {(slice.page - 1) * SCHEDULE_PAGE + 1} to {Math.min(slice.page * SCHEDULE_PAGE, slice.total)} of {slice.total}
          </span>
          <span className="flex gap-1">
            {slice.page > 1 && <Link scroll={false} href={nav.href(nav.view, slice.page - 1)} rel="prev" className="rounded-full px-3 py-1.5 font-semibold text-brand-700 ring-1 ring-zinc-200 hover:bg-brand-50">Previous</Link>}
            {slice.page < slice.pages && <Link scroll={false} href={nav.href(nav.view, slice.page + 1)} rel="next" className="rounded-full px-3 py-1.5 font-semibold text-brand-700 ring-1 ring-zinc-200 hover:bg-brand-50">Next</Link>}
          </span>
        </nav>
      )}
    </div>
  );
}
