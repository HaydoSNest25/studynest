import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Container } from "@/components/ui";
import { RoomCard } from "@/components/rooms/room-card";
import { STAY_TYPE } from "@/components/rooms/labels";
import { ACCESS_OFFER, type AccessFeature } from "@/modules/access/labels";
import { getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/server";
import { filtersFromProfile, liveTowns, parseFilters, searchListings, type Filters } from "@/modules/search/search";
import { getStudentProfile, listCampuses } from "@/modules/students/profile";
import { pinsFor } from "@/modules/maps/maps";
import { mapsBrowserKey } from "@/modules/maps/server";

export const metadata: Metadata = {
  title: "Find a room · StudyNest",
  description: "Rooms in checked, welcoming homes near campuses and hospitals across Australia.",
};

const field = "block w-full rounded-md border border-zinc-300 bg-surface px-3 py-2 text-base outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";

export default function RoomsPage(props: PageProps<"/rooms">) {
  return (
    <Container className="py-10">
      <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Find a room</h1>
      <p className="mt-2 max-w-2xl text-zinc-600">
        Every room here is in a home our team has checked: the host&apos;s ID and police checks for every adult who lives there.
        Exact addresses are shared once a stay is agreed.
      </p>
      <Suspense fallback={<div aria-busy className="mt-8 h-96 animate-pulse rounded-2xl bg-zinc-200/60" />}>
        <Results {...props} />
      </Suspense>
    </Container>
  );
}

function toQuery(f: Filters) {
  const q = new URLSearchParams();
  if (f.town) q.set("town", f.town);
  if (f.campus) q.set("campus", String(f.campus));
  if (f.maxPrice) q.set("maxPrice", String(f.maxPrice / 100));
  for (const t of f.type) q.append("type", t);
  if (f.moveIn) q.set("moveIn", f.moveIn);
  if (f.weeks) q.set("weeks", String(f.weeks));
  for (const k of ["bills", "furnished", "pets", "smoking", "parking", "bathroom"] as const) if (f[k]) q.set(k, "1");
  if (f.sort) q.set("sort", f.sort);
  return q.toString();
}

async function Results({ searchParams }: PageProps<"/rooms">) {
  const params = await searchParams;
  const db = getDb();
  const user = await getCurrentUser();
  const isStudent = !!user?.roles.includes("student");
  const profile = isStudent ? await getStudentProfile(db, user!.id) : null;
  const mapView = params.view === "map";
  const searched = Object.keys(params).filter((k) => k !== "view").length > 0;
  // A student's first visit opens on rooms that fit their profile.
  const filters = !searched && profile?.student ? filtersFromProfile(profile.student, profile.campus) : parseFilters(params);
  const [campusRows, towns] = await Promise.all([listCampuses(db), liveTowns(db)]);
  const campus = filters.campus ? campusRows.find((c) => c.id === filters.campus) ?? null : null;
  const results = await searchListings(db, filters, { student: profile?.student ?? null, campus, viewerId: isStudent ? user!.id : null });
  const back = `/rooms${searched ? `?${toQuery(filters)}` : ""}`;
  const listHref = back;
  const mapHref = `/rooms?${searched ? `${toQuery(filters)}&` : ""}view=map`;
  const pins = pinsFor(results.map((r) => r.listing));
  const canMap = !!user && !!mapsBrowserKey();
  const toggles = [
    ["bills", "Bills included"],
    ["furnished", "Furnished"],
    ["bathroom", "Own bathroom"],
    ["parking", "Parking"],
    ["pets", "Pets allowed"],
    ["smoking", "Smoking allowed"],
  ] as const;

  return (
    <div className="mt-8 grid gap-8 lg:grid-cols-[18rem_1fr]">
      <form method="get" action="/rooms" aria-label="Search filters" className="h-fit space-y-4 rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
        {mapView && <input type="hidden" name="view" value="map" />}
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Town</span>
          <input name="town" list="towns" defaultValue={filters.town ?? ""} placeholder="Any town" className={field} />
          <datalist id="towns">{towns.map((t) => <option key={t} value={t} />)}</datalist>
        </label>
        {campusRows.length > 0 && (
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Distance from campus</span>
            <select name="campus" defaultValue={filters.campus ? String(filters.campus) : ""} className={field}>
              <option value="">No campus</option>
              {campusRows.map((c) => <option key={c.id} value={c.id}>{c.institution}, {c.name}</option>)}
            </select>
          </label>
        )}
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Most a week ($)</span>
          <input name="maxPrice" inputMode="numeric" pattern="[0-9]*" defaultValue={filters.maxPrice ? String(filters.maxPrice / 100) : ""} placeholder="Any" className={field} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Move in</span>
            <input type="date" name="moveIn" defaultValue={filters.moveIn ?? ""} className={field} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Weeks</span>
            <input type="number" name="weeks" min={1} max={104} defaultValue={filters.weeks ?? ""} className={field} />
          </label>
        </div>
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Type of place</legend>
          {(Object.keys(STAY_TYPE) as (keyof typeof STAY_TYPE)[]).map((t) => (
            <label key={t} className="flex items-center gap-2 py-0.5">
              <input type="checkbox" name="type" value={t} defaultChecked={filters.type.includes(t)} />
              {STAY_TYPE[t]}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Access</legend>
          {(Object.keys(ACCESS_OFFER) as AccessFeature[]).map((a) => (
            <label key={a} className="flex items-center gap-2 py-0.5">
              <input type="checkbox" name="access" value={a} defaultChecked={filters.access?.includes(a)} />
              {ACCESS_OFFER[a]}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Must have</legend>
          {toggles.map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 py-0.5">
              <input type="checkbox" name={k} value="1" defaultChecked={!!filters[k]} />
              {label}
            </label>
          ))}
        </fieldset>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Sort by</span>
          <select name="sort" defaultValue={filters.sort ?? (profile?.student ? "match" : "newest")} className={field}>
            {profile?.student && <option value="match">Best match for you</option>}
            <option value="price">Price, lowest first</option>
            <option value="newest">Newest</option>
            {filters.campus && <option value="distance">Closest to campus</option>}
          </select>
        </label>
        <div className="flex items-center gap-3 pt-1">
          <button type="submit" className="rounded-md bg-brand-600 px-4 py-2 font-medium text-white hover:bg-brand-hover">Show rooms</button>
          <Link href="/rooms?sort=newest" className="text-sm text-brand-700 underline">Clear</Link>
        </div>
      </form>

      <section aria-labelledby="results-title">
        <h2 id="results-title" className="mb-1 text-lg font-semibold" aria-live="polite">
          {results.length === 0 ? "No rooms match yet" : `${results.length} room${results.length === 1 ? "" : "s"}`}
        </h2>
        {!searched && profile?.student && (
          <p className="mb-4 text-sm text-zinc-600">Showing rooms that fit your profile. Change the filters to see more.</p>
        )}
        {isStudent && !profile?.complete && (
          <p className="mb-4 rounded-md bg-brand-50 px-4 py-3 text-sm text-brand-900">
            <Link href="/student" className="font-semibold underline">Finish your profile</Link> to see how well each room matches you.
          </p>
        )}
        {!user && (
          <p className="mb-4 rounded-md bg-brand-50 px-4 py-3 text-sm text-brand-900">
            <Link href="/sign-up" className="font-semibold underline">Create a free student account</Link> to see your match with each room, save rooms and ask hosts questions.
          </p>
        )}
        <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Show results as">
          <Link href={listHref} aria-current={!mapView ? "page" : undefined} className={`rounded-full px-4 py-1.5 text-sm font-semibold ring-1 ${!mapView ? "bg-brand-600 text-white ring-brand-600" : "text-brand-700 ring-brand-200 hover:bg-brand-50"}`}>List</Link>
          <Link href={mapHref} aria-current={mapView ? "page" : undefined} className={`rounded-full px-4 py-1.5 text-sm font-semibold ring-1 ${mapView ? "bg-brand-600 text-white ring-brand-600" : "text-brand-700 ring-brand-200 hover:bg-brand-50"}`}>Map</Link>
        </div>
        {mapView && (
          <div className="mb-6">
            {!user ? (
              <p className="rounded-md bg-brand-50 px-4 py-3 text-sm text-brand-900"><Link href="/sign-in" className="font-semibold underline">Sign in</Link> to see rooms on a map.</p>
            ) : !canMap ? (
              <p className="rounded-md bg-zinc-100 px-4 py-3 text-sm text-zinc-700">The map isn&apos;t switched on yet.</p>
            ) : pins ? (
              <>
                <iframe src={`/maps/rooms?p=${encodeURIComponent(pins)}`} title="Map of rooms with weekly prices" loading="lazy" referrerPolicy="strict-origin-when-cross-origin" className="h-[60vh] min-h-80 w-full rounded-2xl border-0 bg-zinc-100" />
                <p className="mt-2 text-sm text-zinc-600">Pins show each room&apos;s approximate area and weekly price, not the exact address. Select a pin to open the room.</p>
              </>
            ) : (
              <p className="rounded-md bg-zinc-100 px-4 py-3 text-sm text-zinc-700">None of these rooms are on the map yet.</p>
            )}
          </div>
        )}
        {results.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-300 bg-surface p-8 text-center">
            <p className="font-medium text-zinc-900">Nothing fits those filters right now.</p>
            <p className="mt-1 text-sm text-zinc-600">
              We&apos;re signing up hosts across Australia. Try fewer filters{towns.length ? `, or look in ${towns.slice(0, 3).join(", ")}` : ""}.
            </p>
          </div>
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {results.map((r) => <RoomCard key={r.listing.id} r={r} canSave={isStudent} back={back} />)}
          </ul>
        )}
      </section>
    </div>
  );
}
