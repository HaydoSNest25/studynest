import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { BookingList } from "@/components/bookings/booking-list";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { listBookingsForHost } from "@/modules/bookings/bookings";
import { finishStays } from "@/modules/stays/stays";
import { BrandLoader } from "@/components/brand-loader";

export default function HostBookingsPage() {
  return (
    <>
      <PageHeader title="Bookings" intro="Students who have signed for your rooms, and where their rent is up to." />
      <Suspense fallback={<BrandLoader />}>
        <List />
      </Suspense>
    </>
  );
}

async function List() {
  const me = await requireUser({ roles: ["host"] });
  await finishStays(getDb());
  const rows = await listBookingsForHost(getDb(), me.id);
  return <BookingList rows={rows} show="student" empty={{ title: "No Bookings Yet", body: "When a student signs your offer, their booking appears here." }} />;
}
