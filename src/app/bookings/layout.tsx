import type { Metadata } from "next";
import { AppShell } from "@/components/app/app-shell";

export const metadata: Metadata = { title: "Booking · StudyNest", robots: { index: false, follow: false } };

// Frame only. The page checks that the viewer is the host, the student or staff.
export default function BookingsLayout({ children }: LayoutProps<"/bookings">) {
  return <AppShell>{children}</AppShell>;
}
