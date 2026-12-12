import { Pagination } from "@/components/pagination";
import { paginate, pageHref } from "@/lib/paginate";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { BookingList } from "@/components/bookings/booking-list";
import { getDb } from "@/db";
import { requireStaff } from "@/modules/auth/server";
import Link from "next/link";
import { formatAud } from "@/lib/money";
import { bookingRef, listBookingsForStaff } from "@/modules/bookings/bookings";
import { REFUND_STATUS_LABEL, refundsNeedingStaff, RULE_LABEL } from "@/modules/bookings/refunds";
import { bondsNeedingAttention } from "@/modules/bookings/bonds";
import { finishStays } from "@/modules/stays/stays";
import { BrandLoader } from "@/components/brand-loader";

export default function AdminBookingsPage({ searchParams }: PageProps<"/admin/bookings">) {
  return (
    <>
      <PageHeader title="Bookings" intro="Every booking, newest stay first. Short stays show their NSW short-term rental registration on the booking page." />
      <Suspense fallback={<BrandLoader />}>
        <List searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: Pick<PageProps<"/admin/bookings">, "searchParams">) {
  const params = await searchParams;
  await requireStaff("money");
  await finishStays(getDb());
  const pg = paginate(await listBookingsForStaff(getDb()), params.page);
  const waiting = await refundsNeedingStaff(getDb());
  const lateBonds = await bondsNeedingAttention(getDb());
  return (
    <>
      {waiting.length > 0 && (
        <section aria-labelledby="refunds-title" className="mb-6 rounded-2xl border border-amber-300 bg-surface p-5 shadow-sm">
          <h2 id="refunds-title" className="mb-2 text-lg font-semibold">Refunds Needing Attention</h2>
          <ul className="divide-y divide-zinc-200 text-sm">
            {waiting.map(({ r }) => (
              <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <Link href={`/bookings/${r.bookingId}#refunds`} className="font-medium text-brand-700 underline">
                  {bookingRef(r.bookingId)}: {formatAud(r.amountCents)}, {RULE_LABEL[r.rule].toLowerCase()}
                </Link>
                <span className="text-zinc-600">{REFUND_STATUS_LABEL[r.status]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {lateBonds.length > 0 && (
        <section aria-labelledby="bonds-title" className="mb-6 rounded-2xl border border-amber-300 bg-surface p-5 shadow-sm">
          <h2 id="bonds-title" className="mb-1 text-lg font-semibold">Bonds Not Lodged in Time</h2>
          <p className="mb-2 text-sm text-zinc-600">Paid to the host, but no bond number recorded by the reminder date. Message the host to lodge it with the state&apos;s bond authority.</p>
          <ul className="divide-y divide-zinc-200 text-sm">
            {lateBonds.map(({ bond, title }) => (
              <li key={bond.bookingId} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <Link href={`/bookings/${bond.bookingId}#bond`} className="font-medium text-brand-700 underline">
                  {bookingRef(bond.bookingId)}: {formatAud(bond.amountCents)} ({bond.state}){title ? `, ${title}` : ""}
                </Link>
                <span className="text-zinc-600">Due {bond.lodgeBy}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <BookingList rows={pg.rows} show="both" empty={{ title: "No Bookings Yet", body: "Bookings appear when a student signs an agreement." }} />
      <Pagination page={pg.page} pages={pg.pages} href={(n) => pageHref("/admin/bookings", params, n)} label="Booking pages" />
    </>
  );
}
