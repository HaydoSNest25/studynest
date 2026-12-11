import { Pagination } from "@/components/pagination";
import { paginate, pageHref } from "@/lib/paginate";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { BookingList } from "@/components/bookings/booking-list";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { listBookingsForStaff } from "@/modules/bookings/bookings";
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
  await requireUser({ roles: ["staff", "admin"] });
  await finishStays(getDb());
  const pg = paginate(await listBookingsForStaff(getDb()), params.page);
  return (
    <>
      <BookingList rows={pg.rows} show="both" empty={{ title: "No bookings yet", body: "Bookings appear when a student signs an agreement." }} />
      <Pagination page={pg.page} pages={pg.pages} href={(n) => pageHref("/admin/bookings", params, n)} label="Booking pages" />
    </>
  );
}
