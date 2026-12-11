import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { BookingList } from "@/components/bookings/booking-list";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { listBookingsForStaff } from "@/modules/bookings/bookings";
import { finishStays } from "@/modules/stays/stays";
import { BrandLoader } from "@/components/brand-loader";

export default function AdminBookingsPage() {
  return (
    <>
      <PageHeader title="Bookings" intro="Every booking, newest stay first. Short stays show their NSW short-term rental registration on the booking page." />
      <Suspense fallback={<BrandLoader />}>
        <List />
      </Suspense>
    </>
  );
}

async function List() {
  await requireUser({ roles: ["staff", "admin"] });
  await finishStays(getDb());
  const rows = await listBookingsForStaff(getDb());
  return <BookingList rows={rows} show="both" empty={{ title: "No bookings yet", body: "Bookings appear when a student signs an agreement." }} />;
}
