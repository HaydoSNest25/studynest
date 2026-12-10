import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { Icon } from "@/components/app/icons";
import { RoomCard } from "@/components/rooms/room-card";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { listSaved, searchListings } from "@/modules/search/search";
import { getStudentProfile } from "@/modules/students/profile";

export default function SavedPage() {
  return (
    <>
      <PageHeader title="Saved rooms" intro="Rooms you've saved to come back to. A room that's no longer available drops off this list." />
      <Suspense fallback={<div aria-busy className="h-60 animate-pulse rounded-2xl bg-zinc-200/60" />}>
        <Saved />
      </Suspense>
    </>
  );
}

async function Saved() {
  const me = await requireUser({ roles: ["student"] });
  const db = getDb();
  const [ids, profile] = await Promise.all([listSaved(db, me.id), getStudentProfile(db, me.id)]);
  // Same rules as search: only rooms that are live right now.
  const all = ids.length
    ? await searchListings(db, { type: [], campus: profile.campus?.id, sort: "match" }, { student: profile.student, campus: profile.campus, viewerId: me.id, limit: 500 })
    : [];
  const rows = all.filter((r) => ids.includes(r.listing.id)).sort((a, b) => ids.indexOf(a.listing.id) - ids.indexOf(b.listing.id));
  if (rows.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-300 bg-surface p-8 text-center">
        <Icon name="heart" className="mx-auto size-8 text-zinc-400" />
        <p className="mt-2 font-medium text-zinc-900">No saved rooms yet</p>
        <p className="text-sm text-zinc-600">
          Tap Save on any room to keep it here. <Link href="/rooms" className="text-brand-700 underline">Find a room</Link>
        </p>
      </div>
    );
  }
  return (
    <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
      {rows.map((r) => <RoomCard key={r.listing.id} r={r} canSave back="/student/saved" />)}
    </ul>
  );
}
