import Link from "next/link";
import { Suspense } from "react";
import { getDb } from "@/db";
import { dashboardCounts } from "@/modules/admin/admin";
import { requireUser } from "@/modules/auth/server";
import { messagingCounts } from "@/modules/messaging/messaging";
import { photosToCheck } from "@/modules/hosts/host-photo";
import { AdminPage } from "./ui";

export default function AdminHome() {
  return (
    <AdminPage title="Overview">
      <Suspense fallback={<p className="text-zinc-600">Loading…</p>}>
        <Overview />
      </Suspense>
    </AdminPage>
  );
}

async function Overview() {
  const me = await requireUser({ roles: ["staff", "admin"] });
  const db = getDb();
  const [c, m, photos] = await Promise.all([dashboardCounts(db), messagingCounts(db), photosToCheck(db)]);
  const tiles = [
    { label: "New enquiries", value: c.newEnquiries, href: "/admin/enquiries?status=new" },
    { label: "Hosts to review", value: c.hostsToReview, href: "/admin/hosts?status=submitted" },
    { label: "Rooms to review", value: c.listingsToReview, href: "/admin/listings?status=submitted" },
    { label: "Messages to answer", value: m.unreadSupport, href: "/admin/messages?show=unread" },
    { label: "Reported messages", value: m.openReports, href: "/admin/messages/reports" },
    { label: "Host photos to check", value: photos.length, href: photos.length === 1 ? `/admin/hosts/${encodeURIComponent(photos[0]!.userId)}` : "/admin/hosts?photo=pending" },
    { label: "Student places live", value: c.placesLive, href: "/admin/supply" },
    { label: "Host accounts", value: c.hosts, href: "/admin/hosts" },
    { label: "Students", value: c.students, href: "/admin/users" },
  ];
  return (
    <>
      <p className="mb-6 text-zinc-600">Welcome back, {me.name.split(" ")[0]}.</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((t) => (
          <Link key={t.label} href={t.href} className="rounded-xl border border-zinc-200 bg-surface p-5 hover:border-brand-300">
            <p className="text-sm text-zinc-600">{t.label}</p>
            <p className="mt-1 font-display text-3xl font-bold tabular-nums">{t.value}</p>
          </Link>
        ))}
      </div>
    </>
  );
}
