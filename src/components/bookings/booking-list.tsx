import Link from "next/link";
import { Icon } from "@/components/app/icons";
import { formatAud } from "@/lib/money";
import { bookingRef, STATUS_LABEL, type listBookingsForHost } from "@/modules/bookings/bookings";

type Row = Awaited<ReturnType<typeof listBookingsForHost>>[number];
const shortDate = (iso: string) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

export function BookingList({ rows, show, empty }: { rows: Row[]; show: "student" | "room" | "both"; empty: { title: string; body: string } }) {
  if (!rows.length) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-300 p-10 text-center">
        <Icon name="bed" className="mx-auto size-8 text-zinc-400" />
        <p className="mt-2 font-medium text-zinc-900">{empty.title}</p>
        <p className="mt-1 text-sm text-zinc-600">{empty.body}</p>
      </div>
    );
  }
  return (
    <ul className="space-y-3">
      {rows.map(({ b, title, town, student, studentAccount, nextDue, owingCents }) => (
        <li key={b.id} className="rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <Link href={`/bookings/${b.id}`} className="font-semibold text-brand-700 hover:underline">
                {show === "student" ? student : title ?? "Room"}
                <span className="sr-only"> booking {bookingRef(b.id)}</span>
              </Link>
              <p className="text-sm text-zinc-600">
                {show === "both" ? `${title ?? "Room"}, ${town ?? ""} · ${student} (${studentAccount}) · ` : show === "room" ? `${town ?? ""} · ` : `${title ?? "Room"} · `}
                {shortDate(b.startsOn)} to {shortDate(b.endsOn)} · {formatAud(b.weeklyRentCents)} a week
              </p>
              <p className="text-sm text-zinc-600">
                {nextDue ? `Next payment ${formatAud(nextDue.amountCents)} due ${shortDate(nextDue.dueOn)} · ${formatAud(owingCents)} still to pay` : "Nothing left to pay"}
              </p>
            </div>
            <span className={`rounded-full px-3 py-1 text-sm font-medium ${b.status === "confirmed" ? "bg-brand-50 text-brand-800" : b.status === "awaiting_payment" ? "bg-amber-100 text-amber-900" : "bg-zinc-100 text-zinc-700"}`}>
              {STATUS_LABEL[b.status]}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}
