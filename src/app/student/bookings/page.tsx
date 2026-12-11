import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { BookingList } from "@/components/bookings/booking-list";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { listBookingsForStudent } from "@/modules/bookings/bookings";
import { finishStays } from "@/modules/stays/stays";
import { BrandLoader } from "@/components/brand-loader";

export default function StudentBookingsPage() {
  return (
    <>
      <PageHeader title="Your bookings" intro="Rooms you've signed for, and their rent payments." />
      <Suspense fallback={<BrandLoader />}>
        <List />
      </Suspense>
    </>
  );
}

async function List() {
  const me = await requireUser({ roles: ["student"] });
  await finishStays(getDb());
  const rows = await listBookingsForStudent(getDb(), me.id);
  return <BookingList rows={rows} show="room" empty={{ title: "No bookings yet", body: "When you sign an agreement for a room, your booking and rent payments appear here." }} />;
}
